package com.fincore.shared.outbox

import com.fincore.shared.infrastructure.Json
import io.micrometer.core.instrument.MeterRegistry
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.scheduling.annotation.EnableScheduling
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Component
import org.springframework.transaction.annotation.Propagation
import org.springframework.transaction.annotation.Transactional
import org.springframework.transaction.support.TransactionTemplate
import java.util.UUID
import java.util.concurrent.ThreadLocalRandom
import kotlin.math.min
import kotlin.math.pow

data class OutboxEvent(
    val id: Long,
    val eventId: UUID,
    val eventType: String,
    val aggregateType: String,
    val aggregateId: String,
    val organizationId: UUID?,
    val payload: String,
    val attempts: Int,
)

/** Consumers must be idempotent: delivery is at-least-once. */
interface OutboxHandler {
    val eventType: String

    /** When true the payload is erased once delivered (e.g. it carries a one-time token). */
    val scrubPayloadOnSuccess: Boolean get() = false

    fun handle(event: OutboxEvent)
}

/** Thrown by a handler for failures that retrying cannot fix: the event goes straight to DEAD. */
class NonRetryableEventException(message: String) : RuntimeException(message)

/** Delay before retry number [attempt] (1-based): uniform in [exp/2, exp], exp = min(max, base * 2^(attempt-1)). */
internal fun equalJitterBackoffMillis(attempt: Int, baseMillis: Long, maxMillis: Long): Long {
    val exp = min(maxMillis.toDouble(), baseMillis * 2.0.pow((attempt - 1).coerceAtLeast(0))).toLong()
    val half = exp / 2
    return half + ThreadLocalRandom.current().nextLong(0, exp - half + 1)
}

@ConfigurationProperties(prefix = "fincore.outbox")
data class OutboxProperties(
    val schedulerEnabled: Boolean = true,
    val batchSize: Int = 20,
    val maxAttempts: Int = 8,
    val baseBackoffMillis: Long = 1_000,
    val maxBackoffMillis: Long = 300_000,
    val leaseSeconds: Long = 300,
)

@Component
class OutboxPublisher(private val jdbc: JdbcClient) {
    /** Persists the event in the caller's transaction (transactional outbox). */
    @Transactional(propagation = Propagation.MANDATORY)
    fun publish(eventType: String, aggregateType: String, aggregateId: String, organizationId: UUID?, payload: Map<String, Any?>): UUID {
        val eventId = UUID.randomUUID()
        jdbc.sql(
            """
            INSERT INTO outbox_event (event_id, event_type, aggregate_type, aggregate_id, organization_id, payload)
            VALUES (:eventId, :type, :aggType, :aggId, :org, CAST(:payload AS jsonb))
            """.trimIndent(),
        )
            .param("eventId", eventId).param("type", eventType).param("aggType", aggregateType)
            .param("aggId", aggregateId).param("org", organizationId).param("payload", Json.write(payload))
            .update()
        return eventId
    }
}

/**
 * Claims events with FOR UPDATE SKIP LOCKED and a lease, so several workers/instances can run
 * concurrently and a crashed worker's events are re-claimed after the lease expires.
 * Retries use exponential backoff with equal jitter; exhausted events move to DEAD (dead letter).
 */
@Component
class OutboxProcessor(
    private val jdbc: JdbcClient,
    handlers: List<OutboxHandler>,
    private val props: OutboxProperties,
    @Qualifier("requiresNewTransactionTemplate") private val tx: TransactionTemplate,
    private val meters: MeterRegistry,
) {
    private val log = LoggerFactory.getLogger(javaClass)
    private val handlersByType = handlers.associateBy { it.eventType }

    private companion object {
        /** Only the worker holding the current claim may record the outcome. */
        const val FENCE = " AND status = 'PROCESSING' AND attempts = :attempts"
    }

    fun processBatch(): Int {
        val claimed = claim()
        claimed.forEach(::dispatch)
        return claimed.size
    }

    /** Processes until no event is immediately available (used by tests and admin tooling). */
    fun drain(maxRounds: Int = 100): Int {
        var total = 0
        repeat(maxRounds) {
            val n = processBatch()
            total += n
            if (n == 0) return total
        }
        return total
    }

    private fun claim(): List<OutboxEvent> = tx.execute {
        jdbc.sql(
            """
            UPDATE outbox_event SET status = 'PROCESSING', attempts = attempts + 1,
                   locked_until = now() + make_interval(secs => :lease)
            WHERE id IN (
                SELECT id FROM outbox_event
                WHERE (status = 'PENDING' AND available_at <= now())
                   OR (status = 'PROCESSING' AND locked_until < now())
                ORDER BY id
                LIMIT :limit
                FOR UPDATE SKIP LOCKED)
            RETURNING id, event_id, event_type, aggregate_type, aggregate_id, organization_id, payload::text AS payload, attempts
            """.trimIndent(),
        )
            .param("lease", props.leaseSeconds.toDouble())
            .param("limit", props.batchSize)
            .query { rs, _ ->
                OutboxEvent(
                    rs.getLong("id"), rs.getObject("event_id", UUID::class.java), rs.getString("event_type"),
                    rs.getString("aggregate_type"), rs.getString("aggregate_id"),
                    rs.getObject("organization_id", UUID::class.java), rs.getString("payload"), rs.getInt("attempts"),
                )
            }.list()
    } ?: emptyList()

    private fun dispatch(event: OutboxEvent) {
        val handler = handlersByType[event.eventType]
        try {
            if (handler == null) throw NonRetryableEventException("No handler for event type ${event.eventType}")
            handler.handle(event)
            val recorded = tx.execute {
                val scrub = if (handler.scrubPayloadOnSuccess) ", payload='{}'::jsonb" else ""
                jdbc.sql("UPDATE outbox_event SET status='DONE', processed_at=now(), locked_until=NULL, last_error=NULL$scrub WHERE id=:id$FENCE")
                    .param("id", event.id).param("attempts", event.attempts).update()
            } ?: 0
            if (recorded == 0) leaseLost(event)
            meters.counter("fincore.outbox.processed", "type", event.eventType, "result", "success").increment()
        } catch (e: Exception) {
            val dead = e is NonRetryableEventException || event.attempts >= props.maxAttempts
            val delay = backoffMillis(event.attempts)
            log.warn("Outbox event {} ({}) failed attempt {}: {}", event.eventId, event.eventType, event.attempts, e.javaClass.simpleName)
            val recorded = tx.execute {
                jdbc.sql(
                    """
                    UPDATE outbox_event SET status = :status, locked_until = NULL, last_error = :err,
                           available_at = now() + make_interval(secs => :delay)
                    WHERE id = :id$FENCE
                    """.trimIndent(),
                )
                    .param("status", if (dead) "DEAD" else "PENDING")
                    .param("err", (e.javaClass.simpleName + ": " + (e.message ?: "")).take(500))
                    .param("delay", delay / 1000.0)
                    .param("id", event.id).param("attempts", event.attempts).update()
            } ?: 0
            if (recorded == 0) { leaseLost(event); return }
            meters.counter("fincore.outbox.processed", "type", event.eventType, "result", if (dead) "dead" else "retry").increment()
        }
    }

    /**
     * The lease expired while this worker was still handling the event and another worker claimed it again: its
     * outcome is no longer this worker's to record (the claim's attempt number acts as a fencing token).
     */
    private fun leaseLost(event: OutboxEvent) {
        log.warn("Outbox event {} ({}): lease lost during attempt {}, outcome left to the newer claim", event.eventId, event.eventType, event.attempts)
        meters.counter("fincore.outbox.lease_lost", "type", event.eventType).increment()
    }

    /** Full jitter: random in [0, min(max, base * 2^(attempt-1))]. */
    /**
     * Exponential backoff with "equal jitter": a delay in [exp/2, exp]. Full jitter ([0, exp]) could draw a delay
     * close to zero and retry a failing receiver at once; half of the exponential delay is always kept.
     */
    fun backoffMillis(attempt: Int): Long = equalJitterBackoffMillis(attempt, props.baseBackoffMillis, props.maxBackoffMillis)
}

@Configuration
@EnableScheduling
@ConditionalOnProperty(prefix = "fincore.outbox", name = ["scheduler-enabled"], havingValue = "true", matchIfMissing = true)
class OutboxSchedulingConfig {
    @Component
    @ConditionalOnProperty(prefix = "fincore.outbox", name = ["scheduler-enabled"], havingValue = "true", matchIfMissing = true)
    class OutboxScheduler(private val processor: OutboxProcessor) {
        @Scheduled(fixedDelayString = "\${fincore.outbox.poll-interval-ms:1000}")
        fun poll() {
            processor.processBatch()
        }
    }
}
