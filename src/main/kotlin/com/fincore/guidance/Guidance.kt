package com.fincore.guidance

import com.fincore.audit.application.AuditEntry
import com.fincore.audit.application.AuditService
import com.fincore.authorization.AccessGuard
import com.fincore.authorization.OrgAccess
import com.fincore.authorization.Permission
import com.fincore.authorization.SpaceKind
import com.fincore.shared.domain.BusinessRuleException
import com.fincore.shared.domain.ConflictException
import com.fincore.shared.domain.NotFoundException
import com.fincore.shared.domain.ValidationException
import com.fincore.shared.events.ProductEvent
import com.fincore.shared.events.ProductEvents
import com.fincore.shared.features.Feature
import com.fincore.shared.features.FeatureFlags
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.sql.Date
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.YearMonth
import java.time.ZoneId
import java.util.UUID

enum class FirstStepKey { ACCOUNT_ADDED, STATEMENT_IMPORTED, SECOND_PERSON, FIRST_EXPENSE, FIRST_DECISION }

data class FirstStep(val key: FirstStepKey, val done: Boolean)

/** [visible]: something is left to do, the person did not hide the list, and the feature is on for this organization. */
data class FirstStepsView(val visible: Boolean, val dismissed: Boolean, val done: Int, val steps: List<FirstStep>)

/**
 * First useful actions of an organization, read from what really exists (never ticked by hand), limited to what the
 * caller's role can do.
 */
@Service
class FirstStepsService(
    private val jdbc: JdbcClient, private val guard: AccessGuard, private val flags: FeatureFlags,
    private val audit: AuditService, private val events: ProductEvents,
) {
    @Transactional(readOnly = true)
    fun get(orgId: UUID): FirstStepsView {
        val access = guard.require(orgId, Permission.ORG_READ)
        return view(access)
    }

    @Transactional
    fun dismiss(orgId: UUID): FirstStepsView {
        val access = guard.require(orgId, Permission.ORG_READ)
        val n = jdbc.sql("INSERT INTO first_steps_dismissal (organization_id, user_id) VALUES (:org, :u) ON CONFLICT DO NOTHING")
            .param("org", orgId).param("u", access.userId).update()
        if (n > 0) {
            audit.record(AuditEntry("first_steps.dismissed", actorUserId = access.userId, organizationId = orgId, objectType = "user", objectId = access.userId.toString()))
            events.record(ProductEvent.FIRST_STEPS_DISMISSED, orgId, access.userId)
        }
        return view(access)
    }

    private fun view(access: OrgAccess): FirstStepsView {
        if (access.kind != SpaceKind.BUSINESS || !flags.isEnabled(Feature.FIRST_STEPS, access.organizationId)) return FirstStepsView(false, false, 0, emptyList())
        val steps = buildList {
            if (access.can(Permission.SOURCE_MANAGE)) add(step(access, FirstStepKey.ACCOUNT_ADDED, "SELECT 1 FROM financial_account WHERE organization_id = :org AND archived_at IS NULL"))
            if (access.can(Permission.IMPORT_CREATE)) add(step(access, FirstStepKey.STATEMENT_IMPORTED,
                "SELECT 1 FROM import_job WHERE organization_id = :org AND status IN ('COMPLETED', 'COMPLETED_WITH_ERRORS')"))
            if (access.can(Permission.MEMBER_MANAGE)) add(step(access, FirstStepKey.SECOND_PERSON,
                """SELECT 1 FROM organization_member WHERE organization_id = :org AND status = 'ACTIVE' AND user_id <> :u
                   UNION ALL SELECT 1 FROM organization_invitation WHERE organization_id = :org AND status = 'PENDING' AND expires_at > now()"""))
            if (access.can(Permission.EXPENSE_CREATE)) add(step(access, FirstStepKey.FIRST_EXPENSE,
                "SELECT 1 FROM expense WHERE organization_id = :org AND submitted_at IS NOT NULL"))
            if (access.can(Permission.EXPENSE_APPROVE) || access.can(Permission.RECONCILIATION_APPROVE)) add(step(access, FirstStepKey.FIRST_DECISION,
                """SELECT 1 FROM expense WHERE organization_id = :org AND decided_by IS NOT NULL
                   UNION ALL SELECT 1 FROM reconciliation_match WHERE organization_id = :org AND decided_by IS NOT NULL"""))
        }
        val dismissed = jdbc.sql("SELECT count(*) FROM first_steps_dismissal WHERE organization_id = :org AND user_id = :u")
            .param("org", access.organizationId).param("u", access.userId).query(Long::class.java).single() > 0
        return FirstStepsView(!dismissed && steps.any { !it.done }, dismissed, steps.count { it.done }, steps)
    }

    private fun step(access: OrgAccess, key: FirstStepKey, existsSql: String): FirstStep {
        var q = jdbc.sql("SELECT EXISTS ($existsSql)").param("org", access.organizationId)
        if (":u" in existsSql) q = q.param("u", access.userId)
        return FirstStep(key, q.query(Boolean::class.java).single())
    }
}

enum class ReviewItemKey { STATEMENTS, MATCHES, EXCEPTIONS, EXPENSES, PAYMENTS }

/** [pending]: how many things are left (accounts without a movement this month, proposals, exceptions, expenses). */
data class ReviewItem(val key: ReviewItemKey, val pending: Long)

data class MonthReviewView(
    val month: String, val enabled: Boolean, val items: List<ReviewItem>, val openItems: Int,
    val completedAt: Instant?, val completedByName: String?, val openItemsAtCompletion: Int?, val canComplete: Boolean,
)

/**
 * Month review: what is left to look at for a past month, and who said it was looked at. Management information only:
 * it is not an accounting close, locks nothing and can be reopened.
 */
@Service
class MonthReviewService(
    private val jdbc: JdbcClient, private val guard: AccessGuard, private val flags: FeatureFlags,
    private val audit: AuditService, private val events: ProductEvents, private val clock: Clock,
) {
    @Transactional(readOnly = true)
    fun get(orgId: UUID, month: String?): MonthReviewView {
        val access = guard.require(orgId, Permission.RECONCILIATION_READ)
        return view(access, pastMonth(month))
    }

    @Transactional
    fun complete(orgId: UUID, month: String, acknowledgeOpenItems: Boolean): MonthReviewView {
        val access = guard.require(orgId, Permission.RECONCILIATION_APPROVE)
        requireEnabled(orgId)
        val m = pastMonth(month)
        val open = items(access, m).count { it.pending > 0 }
        if (open > 0 && !acknowledgeOpenItems) {
            throw BusinessRuleException("$open item(s) are still open for $m. Resend with acknowledgeOpenItems=true to complete the review anyway.", "MONTH_REVIEW_OPEN_ITEMS")
        }
        val n = jdbc.sql(
            """
            INSERT INTO month_review (organization_id, month, completed_by, open_items) VALUES (:org, :m, :u, :open)
            ON CONFLICT (organization_id, month) DO NOTHING
            """.trimIndent(),
        ).param("org", orgId).param("m", m.toString()).param("u", access.userId).param("open", open).update()
        if (n == 0) throw ConflictException("This month is already reviewed", "MONTH_ALREADY_REVIEWED")
        audit.record(AuditEntry("month_review.completed", actorUserId = access.userId, organizationId = orgId, objectType = "month_review",
            objectId = m.toString(), metadata = mapOf("openItems" to open)))
        events.record(ProductEvent.MONTH_REVIEW_COMPLETED, orgId, access.userId, mapOf("open_items" to if (open == 0) "NONE" else "SOME"))
        return view(access, m)
    }

    @Transactional
    fun reopen(orgId: UUID, month: String): MonthReviewView {
        val access = guard.require(orgId, Permission.RECONCILIATION_APPROVE)
        requireEnabled(orgId)
        val m = pastMonth(month)
        val n = jdbc.sql("DELETE FROM month_review WHERE organization_id = :org AND month = :m").param("org", orgId).param("m", m.toString()).update()
        if (n == 0) throw NotFoundException("This month has not been reviewed")
        audit.record(AuditEntry("month_review.reopened", actorUserId = access.userId, organizationId = orgId, objectType = "month_review", objectId = m.toString()))
        return view(access, m)
    }

    private fun requireEnabled(orgId: UUID) { if (!flags.isEnabled(Feature.MONTH_REVIEW, orgId)) throw NotFoundException() }

    private fun view(access: OrgAccess, m: YearMonth): MonthReviewView {
        if (!flags.isEnabled(Feature.MONTH_REVIEW, access.organizationId)) return MonthReviewView(m.toString(), false, emptyList(), 0, null, null, null, false)
        val items = items(access, m)
        data class Done(val at: Instant, val by: String, val open: Int)
        val done = jdbc.sql(
            """SELECT r.completed_at, u.first_name || ' ' || u.last_name, r.open_items FROM month_review r JOIN app_user u ON u.id = r.completed_by
               WHERE r.organization_id = :org AND r.month = :m""",
        ).param("org", access.organizationId).param("m", m.toString())
            .query { rs, _ -> Done(rs.getTimestamp(1).toInstant(), rs.getString(2), rs.getInt(3)) }.optional().orElse(null)
        return MonthReviewView(m.toString(), true, items, items.count { it.pending > 0 }, done?.at, done?.by, done?.open,
            done == null && access.can(Permission.RECONCILIATION_APPROVE))
    }

    private fun items(access: OrgAccess, m: YearMonth): List<ReviewItem> = buildList {
        fun count(key: ReviewItemKey, sql: String) {
            var q = jdbc.sql(sql).param("org", access.organizationId).param("to", Date.valueOf(m.atEndOfMonth()))
            if (":from" in sql) q = q.param("from", Date.valueOf(m.atDay(1)))
            add(ReviewItem(key, q.query(Long::class.java).single()))
        }
        // Accounts that existed by the end of the month and show no movement in it. It can be true, so it never blocks.
        count(ReviewItemKey.STATEMENTS,
            """SELECT count(*) FROM financial_account a JOIN financial_source s ON s.id = a.source_id
               WHERE a.organization_id = :org AND a.archived_at IS NULL AND s.type <> 'INTERNAL_BOOKS'
                 AND NOT EXISTS (SELECT 1 FROM financial_transaction t WHERE t.organization_id = :org AND t.account_id = a.id AND t.booking_date BETWEEN :from AND :to)""")
        count(ReviewItemKey.MATCHES,
            """SELECT count(*) FROM reconciliation_match m JOIN financial_transaction t ON t.id = m.statement_transaction_id
               WHERE m.organization_id = :org AND m.status = 'PROPOSED' AND t.booking_date <= :to""")
        count(ReviewItemKey.EXCEPTIONS,
            """SELECT count(*) FROM reconciliation_exception e JOIN financial_transaction t ON t.id = e.transaction_id
               WHERE e.organization_id = :org AND e.status = 'OPEN' AND t.booking_date <= :to""")
        if (access.can(Permission.EXPENSE_READ)) {
            count(ReviewItemKey.EXPENSES, "SELECT count(*) FROM expense WHERE organization_id = :org AND status = 'SUBMITTED' AND expense_date <= :to")
            count(ReviewItemKey.PAYMENTS, "SELECT count(*) FROM expense WHERE organization_id = :org AND status = 'APPROVED' AND expense_date <= :to")
        }
    }

    /** A finished month, up to five years back; by default the last one. */
    private fun pastMonth(value: String?): YearMonth {
        val current = YearMonth.from(LocalDate.now(clock.withZone(ZONE)))
        val m = if (value == null) current.minusMonths(1) else Months.parse(value)
        if (!m.isBefore(current)) throw ValidationException("Only a finished month can be reviewed", code = "INVALID_MONTH")
        if (m.isBefore(current.minusYears(5))) throw ValidationException("The month is too old", code = "INVALID_MONTH")
        return m
    }

    private companion object { val ZONE: ZoneId = ZoneId.of("Africa/Lome") }
}

internal object Months {
    private val SHAPE = Regex("^[0-9]{4}-(0[1-9]|1[0-2])$")
    fun parse(value: String): YearMonth =
        if (SHAPE.matches(value)) YearMonth.parse(value) else throw ValidationException("month must be YYYY-MM", code = "INVALID_MONTH")
}

enum class RatedInsight(val feature: Feature, val permission: Permission) {
    MONTHLY_SUMMARY(Feature.MONTHLY_SUMMARY, Permission.BALANCE_READ),
    MONTH_REVIEW(Feature.MONTH_REVIEW, Permission.RECONCILIATION_READ),
}

/** [useful] is null while the caller has not answered. */
data class InsightFeedbackView(val insight: RatedInsight, val period: String, val useful: Boolean?)

/** "Was this useful?", once per person, summary and month; the answer can be changed. No free text. */
@Service
class InsightFeedbackService(private val jdbc: JdbcClient, private val guard: AccessGuard, private val audit: AuditService, private val events: ProductEvents) {
    @Transactional(readOnly = true)
    fun get(orgId: UUID, insight: RatedInsight, period: String): InsightFeedbackView {
        val access = guard.require(orgId, insight.permission)
        val month = Months.parse(period).toString()
        val useful = jdbc.sql("SELECT useful FROM insight_feedback WHERE organization_id = :org AND user_id = :u AND insight = :i AND period = :p")
            .param("org", orgId).param("u", access.userId).param("i", insight.name).param("p", month).query(Boolean::class.java).optional().orElse(null)
        return InsightFeedbackView(insight, month, useful)
    }

    @Transactional
    fun answer(orgId: UUID, insight: RatedInsight, period: String, useful: Boolean): InsightFeedbackView {
        val access = guard.require(orgId, insight.permission)
        val month = Months.parse(period).toString()
        jdbc.sql(
            """
            INSERT INTO insight_feedback (organization_id, user_id, insight, period, useful) VALUES (:org, :u, :i, :p, :useful)
            ON CONFLICT (organization_id, user_id, insight, period) DO UPDATE SET useful = :useful, answered_at = now()
            """.trimIndent(),
        ).param("org", orgId).param("u", access.userId).param("i", insight.name).param("p", month).param("useful", useful).update()
        audit.record(AuditEntry("insight.rated", actorUserId = access.userId, organizationId = orgId, objectType = "insight", objectId = insight.name,
            metadata = mapOf("period" to month)))
        events.record(ProductEvent.INSIGHT_RATED, orgId, access.userId, mapOf("insight" to insight.name, "answer" to if (useful) "USEFUL" else "NOT_USEFUL"))
        return InsightFeedbackView(insight, month, useful)
    }
}
