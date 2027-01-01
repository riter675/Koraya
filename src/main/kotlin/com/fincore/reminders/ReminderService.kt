package com.fincore.reminders

import com.fincore.authorization.Permission
import com.fincore.authorization.Role
import com.fincore.notifications.NotificationCentre
import com.fincore.notifications.NotificationKind
import com.fincore.shared.features.Feature
import com.fincore.shared.features.FeatureFlags
import com.fincore.shared.infrastructure.PersonalFeature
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
import java.sql.Date
import java.sql.Timestamp
import java.time.Clock
import java.time.Duration
import java.time.LocalDate
import java.time.YearMonth
import java.time.ZoneId
import java.util.UUID

@ConfigurationProperties(prefix = "fincore.reminders")
data class ReminderProperties(val enabled: Boolean = true, val cron: String = "0 0 7 * * *")

/**
 * Deterministic reminder rules, evaluated once a day. Each rule reads the current state, so a task done meanwhile sends
 * nothing. One person's failure never stops the others. Wording, caps and choices belong to [NotificationCentre].
 */
@Service
class ReminderService(
    private val jdbc: JdbcClient, private val centre: NotificationCentre, private val flags: FeatureFlags,
    private val personal: PersonalFeature, private val meters: MeterRegistry, private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(javaClass)

    private data class Target(val orgId: UUID, val userId: UUID, val role: String?)

    /** Number of reminders sent, by kind. */
    fun run(): Map<NotificationKind, Int> {
        val today = LocalDate.now(clock.withZone(ZONE))
        val lastMonth = YearMonth.from(today).minusMonths(1)
        return mapOf(
            NotificationKind.APPROVALS_WAITING to send(NotificationKind.APPROVALS_WAITING, null, approvers()) { "approvals:${it.orgId}:$today" },
            NotificationKind.MONTH_REVIEW_DUE to if (today.dayOfMonth !in 3..10) 0 else
                send(NotificationKind.MONTH_REVIEW_DUE, lastMonth, reviewers(lastMonth)) { "review:${it.orgId}:$lastMonth" },
            NotificationKind.MONTHLY_SUMMARY to if (today.dayOfMonth !in 1..5 || !personal.enabled) 0 else
                send(NotificationKind.MONTHLY_SUMMARY, lastMonth, summaries(lastMonth)) { "summary:$lastMonth" },
        )
    }

    private fun send(kind: NotificationKind, period: YearMonth?, targets: List<Target>, key: (Target) -> String): Int {
        var sent = 0
        for (t in targets) {
            try {
                if (flags.isEnabled(Feature.REMINDERS, t.orgId) && centre.remind(t.userId, t.orgId, kind, key(t), period?.toString())) sent++
            } catch (e: Exception) {
                log.warn("Reminder {} failed for one person: {}", kind, e.javaClass.simpleName)
                meters.counter("fincore.reminders.failed", "kind", kind.name).increment()
            }
        }
        if (sent > 0) meters.counter("fincore.reminders.sent", "kind", kind.name).increment(sent.toDouble())
        return sent
    }

    /** Members who may decide on an expense submitted by someone else more than a day ago (four-eyes, like the approval itself). */
    private fun approvers(): List<Target> = jdbc.sql(
        """
        SELECT m.organization_id, m.user_id, m.role FROM organization_member m JOIN organization o ON o.id = m.organization_id
        WHERE m.status = 'ACTIVE' AND o.status = 'ACTIVE' AND o.kind = 'BUSINESS' AND EXISTS (
            SELECT 1 FROM expense e WHERE e.organization_id = m.organization_id AND e.status = 'SUBMITTED' AND e.created_by <> m.user_id AND e.submitted_at < :before)
        """.trimIndent(),
    ).param("before", Timestamp.from(clock.instant().minus(Duration.ofDays(1)))).query(::target).list().filter { may(it, Permission.EXPENSE_APPROVE) }

    private fun reviewers(month: YearMonth): List<Target> = jdbc.sql(
        """
        SELECT m.organization_id, m.user_id, m.role FROM organization_member m JOIN organization o ON o.id = m.organization_id
        WHERE m.status = 'ACTIVE' AND o.status = 'ACTIVE' AND o.kind = 'BUSINESS'
          AND EXISTS (SELECT 1 FROM financial_transaction t WHERE t.organization_id = o.id AND t.booking_date BETWEEN :from AND :to)
          AND NOT EXISTS (SELECT 1 FROM month_review r WHERE r.organization_id = o.id AND r.month = :m)
        """.trimIndent(),
    ).param("from", Date.valueOf(month.atDay(1))).param("to", Date.valueOf(month.atEndOfMonth())).param("m", month.toString()).query(::target).list()
        .filter { may(it, Permission.RECONCILIATION_APPROVE) && flags.isEnabled(Feature.MONTH_REVIEW, it.orgId) }

    private fun summaries(month: YearMonth): List<Target> = jdbc.sql(
        """
        SELECT o.id, o.created_by, NULL FROM organization o
        WHERE o.status = 'ACTIVE' AND o.kind = 'PERSONAL'
          AND EXISTS (SELECT 1 FROM financial_transaction t WHERE t.organization_id = o.id AND t.excluded_at IS NULL AND t.booking_date BETWEEN :from AND :to)
        """.trimIndent(),
    ).param("from", Date.valueOf(month.atDay(1))).param("to", Date.valueOf(month.atEndOfMonth())).query(::target).list()
        .filter { flags.isEnabled(Feature.MONTHLY_SUMMARY, it.orgId) }

    private fun may(t: Target, p: Permission) = Role.entries.firstOrNull { it.name == t.role }?.has(p) == true

    private fun target(rs: java.sql.ResultSet, @Suppress("UNUSED_PARAMETER") n: Int) =
        Target(rs.getObject(1, UUID::class.java), rs.getObject(2, UUID::class.java), rs.getString(3))

    private companion object { val ZONE: ZoneId = ZoneId.of("Africa/Lome") }
}

@Configuration
@EnableScheduling
@ConditionalOnProperty(prefix = "fincore.reminders", name = ["enabled"], havingValue = "true", matchIfMissing = true)
class ReminderSchedulingConfig {
    @Component
    @ConditionalOnProperty(prefix = "fincore.reminders", name = ["enabled"], havingValue = "true", matchIfMissing = true)
    class ReminderScheduler(private val reminders: ReminderService) {
        private val log = LoggerFactory.getLogger(javaClass)

        @Scheduled(cron = "\${fincore.reminders.cron:0 0 7 * * *}", zone = "Africa/Lome")
        fun run() {
            try { log.info("Reminders sent: {}", reminders.run()) } catch (e: Exception) { log.error("Reminder run failed", e) }
        }
    }
}
