package com.fincore.retention

import com.fincore.audit.application.AuditEntry
import com.fincore.audit.application.AuditService
import io.micrometer.core.instrument.MeterRegistry
import org.slf4j.LoggerFactory
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.scheduling.annotation.EnableScheduling
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Component
import org.springframework.stereotype.Service
import org.springframework.transaction.support.TransactionTemplate
import java.sql.Timestamp
import java.time.Clock
import java.time.Duration
import java.time.Instant

/**
 * Retention periods (ADR-0018). Defaults are engineering proposals pending legal review; every value can be changed
 * per environment. [completedImportFiles] is null by default: files behind booked transactions are accounting
 * evidence and are kept until counsel sets a period.
 */
@ConfigurationProperties("fincore.retention")
data class RetentionProperties(
    val enabled: Boolean = true,
    val cron: String = "0 30 3 * * *",
    val batchSize: Int = 1000,
    /** Sessions (IP address, user agent) after expiry or revocation. */
    val sessions: Duration = Duration.ofDays(90),
    /** Expired access/refresh tokens, MFA challenges and one-time tokens (hashes only). */
    val expiredCredentials: Duration = Duration.ofDays(7),
    val outboxDone: Duration = Duration.ofDays(30),
    val outboxDead: Duration = Duration.ofDays(180),
    /** Finished webhook deliveries (their body copies business data). */
    val webhookDeliveries: Duration = Duration.ofDays(90),
    /** Raw files and raw error rows of imports that were rejected or failed: no booked transaction depends on them. */
    val unusedImportFiles: Duration = Duration.ofDays(90),
    val completedImportFiles: Duration? = null,
    /** Pseudonymous usage events: long enough to compare a year with the next, no longer. */
    val productEvents: Duration = Duration.ofDays(395),
    val notifications: Duration = Duration.ofDays(180),
) {
    init {
        require(batchSize in 1..50_000) { "fincore.retention.batch-size must be between 1 and 50000" }
        listOfNotNull(sessions, expiredCredentials, outboxDone, outboxDead, webhookDeliveries, unusedImportFiles, completedImportFiles, productEvents, notifications)
            .forEach { require(!it.isNegative && !it.isZero) { "retention periods must be positive" } }
    }
}

/**
 * Deletes data whose retention period is over. Runs as the schema owner (tenant-less work, like the outbox workers),
 * in bounded batches, each in its own short transaction. Every statement is idempotent, so two instances running at
 * the same time only duplicate effort; SKIP LOCKED keeps them from waiting on each other.
 * Audit history is out of scope on purpose: see the audit_purge_before() database function.
 */
@Service
class RetentionService(
    private val jdbc: JdbcClient,
    private val transactionTemplate: TransactionTemplate,
    private val audit: AuditService,
    private val props: RetentionProperties,
    private val meters: MeterRegistry,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(javaClass)

    private class Rule(val name: String, val cutoff: Duration, val sql: String)

    private fun rules(): List<Rule> = listOfNotNull(
        // Tokens first: sessions cannot be deleted while tokens still reference them.
        Rule("access_token", props.expiredCredentials,
            "DELETE FROM access_token WHERE token_hash IN (SELECT token_hash FROM access_token WHERE expires_at < :cutoff LIMIT :n FOR UPDATE SKIP LOCKED)"),
        Rule("refresh_token", props.expiredCredentials,
            "DELETE FROM refresh_token WHERE token_hash IN (SELECT token_hash FROM refresh_token WHERE expires_at < :cutoff LIMIT :n FOR UPDATE SKIP LOCKED)"),
        // Foreign keys are checked at the end of the statement, so a session and its remaining tokens go together.
        Rule("user_session", props.sessions,
            """
            WITH s AS (SELECT id FROM user_session WHERE expires_at < :cutoff OR revoked_at < :cutoff LIMIT :n FOR UPDATE SKIP LOCKED),
                 a AS (DELETE FROM access_token WHERE session_id IN (SELECT id FROM s)),
                 r AS (DELETE FROM refresh_token WHERE session_id IN (SELECT id FROM s))
            DELETE FROM user_session WHERE id IN (SELECT id FROM s)
            """.trimIndent()),
        // A push device stops being usable when the session that registered it ends; forget it then.
        Rule("push_device", Duration.ZERO,
            """
            DELETE FROM push_device WHERE id IN (
                SELECT d.id FROM push_device d JOIN user_session s ON s.id = d.session_id
                WHERE s.revoked_at IS NOT NULL OR s.expires_at < :cutoff LIMIT :n FOR UPDATE OF d SKIP LOCKED)
            """.trimIndent()),
        Rule("mfa_challenge", props.expiredCredentials,
            "DELETE FROM mfa_challenge WHERE token_hash IN (SELECT token_hash FROM mfa_challenge WHERE expires_at < :cutoff LIMIT :n FOR UPDATE SKIP LOCKED)"),
        Rule("one_time_token", props.expiredCredentials,
            "DELETE FROM one_time_token WHERE token_hash IN (SELECT token_hash FROM one_time_token WHERE expires_at < :cutoff LIMIT :n FOR UPDATE SKIP LOCKED)"),
        Rule("idempotency_record", Duration.ZERO,
            """
            DELETE FROM idempotency_record WHERE (scope, principal_id, idempotency_key) IN (
                SELECT scope, principal_id, idempotency_key FROM idempotency_record WHERE expires_at < :cutoff LIMIT :n FOR UPDATE SKIP LOCKED)
            """.trimIndent()),
        Rule("rate_limit_window", Duration.ZERO,
            "DELETE FROM rate_limit_window WHERE ctid IN (SELECT ctid FROM rate_limit_window WHERE expires_at < :cutoff LIMIT :n)"),
        Rule("outbox_event.done", props.outboxDone,
            "DELETE FROM outbox_event WHERE id IN (SELECT id FROM outbox_event WHERE status = 'DONE' AND coalesce(processed_at, created_at) < :cutoff LIMIT :n FOR UPDATE SKIP LOCKED)"),
        Rule("outbox_event.dead", props.outboxDead,
            "DELETE FROM outbox_event WHERE id IN (SELECT id FROM outbox_event WHERE status = 'DEAD' AND coalesce(processed_at, created_at) < :cutoff LIMIT :n FOR UPDATE SKIP LOCKED)"),
        Rule("webhook_delivery", props.webhookDeliveries,
            "DELETE FROM webhook_delivery WHERE id IN (SELECT id FROM webhook_delivery WHERE status IN ('SUCCEEDED', 'DEAD') AND created_at < :cutoff LIMIT :n FOR UPDATE SKIP LOCKED)"),
        Rule("product_event", props.productEvents,
            "DELETE FROM product_event WHERE event_id IN (SELECT event_id FROM product_event WHERE occurred_at < :cutoff LIMIT :n FOR UPDATE SKIP LOCKED)"),
        Rule("notification", props.notifications,
            "DELETE FROM notification WHERE id IN (SELECT id FROM notification WHERE created_at < :cutoff LIMIT :n FOR UPDATE SKIP LOCKED)"),
        // Raw content of imports that booked nothing: the file and the raw copy of each rejected row. The job row
        // (counts, hash, error codes) stays as the record that the import happened.
        Rule("import_file.unused", props.unusedImportFiles,
            """
            WITH j AS (SELECT f.import_job_id AS id FROM import_file f JOIN import_job ij ON ij.id = f.import_job_id
                       WHERE ij.status IN ('REJECTED', 'FAILED') AND coalesce(ij.completed_at, ij.created_at) < :cutoff
                       LIMIT :n FOR UPDATE OF f SKIP LOCKED),
                 e AS (UPDATE import_error SET raw_row = NULL WHERE import_job_id IN (SELECT id FROM j) AND raw_row IS NOT NULL)
            DELETE FROM import_file WHERE import_job_id IN (SELECT id FROM j)
            """.trimIndent()),
        props.completedImportFiles?.let {
            Rule("import_file.completed", it,
                """
                WITH j AS (SELECT f.import_job_id AS id FROM import_file f JOIN import_job ij ON ij.id = f.import_job_id
                           WHERE ij.status IN ('COMPLETED', 'COMPLETED_WITH_ERRORS') AND coalesce(ij.completed_at, ij.created_at) < :cutoff
                           LIMIT :n FOR UPDATE OF f SKIP LOCKED),
                     e AS (UPDATE import_error SET raw_row = NULL WHERE import_job_id IN (SELECT id FROM j) AND raw_row IS NOT NULL)
                DELETE FROM import_file WHERE import_job_id IN (SELECT id FROM j)
                """.trimIndent())
        },
    )

    /** Runs every rule to completion and returns the number of rows removed per rule. */
    fun purge(now: Instant = clock.instant()): Map<String, Long> {
        val result = LinkedHashMap<String, Long>()
        for (rule in rules()) {
            val cutoff = Timestamp.from(now.minus(rule.cutoff))
            var total = 0L
            while (true) {
                val n = transactionTemplate.execute { jdbc.sql(rule.sql).param("cutoff", cutoff).param("n", props.batchSize).update() } ?: 0
                total += n
                if (n < props.batchSize) break
            }
            result[rule.name] = total
            if (total > 0) meters.counter("fincore.retention.purged", "rule", rule.name).increment(total.toDouble())
        }
        audit.recordIndependent(AuditEntry("retention.purge.completed", objectType = "retention", metadata = mapOf("purged" to result)))
        log.info("Retention purge completed: {}", result)
        return result
    }
}

@Configuration
@EnableScheduling
@ConditionalOnProperty(prefix = "fincore.retention", name = ["enabled"], havingValue = "true", matchIfMissing = true)
class RetentionSchedulingConfig {
    @Component
    @ConditionalOnProperty(prefix = "fincore.retention", name = ["enabled"], havingValue = "true", matchIfMissing = true)
    class RetentionScheduler(private val retention: RetentionService) {
        private val log = LoggerFactory.getLogger(javaClass)

        @Scheduled(cron = "\${fincore.retention.cron:0 30 3 * * *}", zone = "UTC")
        fun run() {
            try {
                retention.purge()
            } catch (e: Exception) {
                // The next run resumes where this one stopped (every batch committed on its own).
                log.error("Retention purge failed", e)
            }
        }
    }
}
