package com.fincore.shared.outbox

import io.micrometer.core.instrument.Gauge
import io.micrometer.core.instrument.MeterRegistry
import org.slf4j.LoggerFactory
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Component
import java.util.concurrent.atomic.AtomicLong

/**
 * Backlog gauges for alerting (OBSERVABILITY.md): events waiting or in progress, and how long the oldest event that is
 * due (not a retry scheduled for later) has been waiting. Refreshed periodically, not on every scrape; both queries
 * use the partial indexes on PENDING and PROCESSING rows. Dead letters are counted by `fincore.outbox.processed`.
 */
@Component
class OutboxMetrics(private val jdbc: JdbcClient, meters: MeterRegistry) {
    private val pending = AtomicLong()
    private val processing = AtomicLong()
    private val overdueSeconds = AtomicLong()

    init {
        Gauge.builder("fincore.outbox.backlog", pending) { it.get().toDouble() }.tag("status", "pending")
            .description("Outbox events waiting for a worker (including scheduled retries)").register(meters)
        Gauge.builder("fincore.outbox.backlog", processing) { it.get().toDouble() }.tag("status", "processing")
            .description("Outbox events claimed by a worker").register(meters)
        Gauge.builder("fincore.outbox.overdue", overdueSeconds) { it.get().toDouble() }.baseUnit("seconds")
            .description("Age of the oldest outbox event that is due and not yet claimed").register(meters)
    }

    fun refresh() {
        jdbc.sql(
            """
            SELECT count(*) FILTER (WHERE status = 'PENDING'),
                   count(*) FILTER (WHERE status = 'PROCESSING'),
                   coalesce(extract(epoch FROM now() - min(available_at) FILTER (WHERE status = 'PENDING' AND available_at <= now())), 0)::bigint
            FROM outbox_event WHERE status IN ('PENDING', 'PROCESSING')
            """.trimIndent(),
        ).query { rs, _ ->
            pending.set(rs.getLong(1)); processing.set(rs.getLong(2)); overdueSeconds.set(rs.getLong(3))
        }.single()
    }
}

@Component
@ConditionalOnProperty(prefix = "fincore.outbox", name = ["scheduler-enabled"], havingValue = "true", matchIfMissing = true)
class OutboxMetricsScheduler(private val metrics: OutboxMetrics) {
    private val log = LoggerFactory.getLogger(javaClass)

    @Scheduled(fixedDelayString = "\${fincore.outbox.metrics-interval-ms:30000}")
    fun refresh() {
        try {
            metrics.refresh()
        } catch (e: Exception) {
            log.warn("Outbox metrics refresh failed: {}", e.javaClass.simpleName)
        }
    }
}
