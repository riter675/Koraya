package com.fincore.expenses.application

import com.fincore.audit.application.AuditEntry
import com.fincore.audit.application.AuditService
import com.fincore.authorization.AccessGuard
import com.fincore.authorization.Permission
import com.fincore.expenses.domain.BudgetHealth
import com.fincore.expenses.domain.BudgetUsage
import com.fincore.shared.domain.ConflictException
import com.fincore.shared.domain.CurrencyCodes
import com.fincore.shared.domain.Money
import com.fincore.shared.domain.NotFoundException
import com.fincore.shared.domain.ValidationException
import com.fincore.shared.infrastructure.Json
import org.springframework.dao.DataIntegrityViolationException
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import tools.jackson.module.kotlin.readValue
import java.math.BigDecimal
import java.sql.ResultSet
import java.sql.SQLException
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

data class BudgetView(
    val id: UUID, val name: String, val categoryId: UUID, val categoryName: String, val currency: String, val amountMinor: Long,
    val periodStart: LocalDate, val periodEnd: LocalDate, val warningThresholdPct: Int,
    /** Approved + paid expenses dated in the period. */
    val consumedMinor: BigDecimal,
    /** Submitted expenses awaiting a decision. */
    val committedMinor: BigDecimal,
    val remainingMinor: BigDecimal, val utilisationBasisPoints: Long, val health: BudgetHealth, val createdAt: Instant,
    val version: Long = 0,
    /** Ceiling minus consumed minus committed: what can still be approved without going over. */
    val availableMinor: BigDecimal = BigDecimal.ZERO,
)

/** Changes to a budget; a null field is kept. Changing the amount or the period requires a [reason]. */
data class BudgetChange(
    val name: String? = null, val amount: BigDecimal? = null, val periodStart: LocalDate? = null, val periodEnd: LocalDate? = null,
    val warningThresholdPct: Int? = null, val reason: String? = null,
    /** Explicitly accept an amount below what approved, paid and submitted expenses already use. */
    val allowBelowUsage: Boolean = false,
)

/** What the budget said at one version: kept so a revised budget never silently rewrites what it used to allow. */
data class BudgetTerms(val name: String, val amountMinor: Long, val periodStart: LocalDate, val periodEnd: LocalDate, val warningThresholdPct: Int)

data class BudgetRevisionView(
    val version: Long, val change: String, val changedAt: Instant, val changedBy: UUID, val changedByName: String,
    val reason: String?, val previous: BudgetTerms?, val current: BudgetTerms,
)

data class BudgetInput(
    val name: String, val categoryId: UUID, val currency: String, val amount: BigDecimal,
    val periodStart: LocalDate, val periodEnd: LocalDate, val warningThresholdPct: Int?,
)

/** Budget row as needed by the expense approval check (locked by the caller's transaction). */
internal data class BudgetLock(val id: UUID, val amountMinor: Long, val periodStart: LocalDate, val periodEnd: LocalDate, val warningThresholdPct: Int)

@Service
class BudgetService(private val jdbc: JdbcClient, private val guard: AccessGuard, private val audit: AuditService) {

    @Transactional
    fun create(orgId: UUID, input: BudgetInput): BudgetView {
        val access = guard.require(orgId, Permission.BUDGET_MANAGE)
        val name = input.name.trim()
        if (name.isEmpty() || name.length > 120) throw ValidationException("name must be 1-120 characters")
        val currency = CurrencyCodes.requireValid(input.currency.uppercase())
        val amount = Money.fromDecimal(input.amount, currency)
        if (amount.amountMinor <= 0) throw ValidationException("amount must be positive", code = "INVALID_AMOUNT")
        if (input.periodEnd.isBefore(input.periodStart)) throw ValidationException("periodEnd must not be before periodStart", code = "INVALID_PERIOD")
        if (input.periodStart.plusDays(366).isBefore(input.periodEnd)) throw ValidationException("A budget period cannot exceed 366 days", code = "PERIOD_TOO_LARGE")
        val threshold = input.warningThresholdPct ?: 80
        if (threshold !in 1..100) throw ValidationException("warningThresholdPct must be 1-100")
        requireExpenseCategory(jdbc, orgId, input.categoryId)
        val id = UUID.randomUUID()
        try {
            jdbc.sql(
                """
                INSERT INTO budget (id, organization_id, name, category_id, currency, amount_minor, period_start, period_end, warning_threshold_pct, created_by)
                VALUES (:id, :org, :name, :cat, :cur, :amt, :ps, :pe, :th, :u)
                """.trimIndent(),
            ).param("id", id).param("org", orgId).param("name", name).param("cat", input.categoryId).param("cur", currency)
                .param("amt", amount.amountMinor).param("ps", input.periodStart).param("pe", input.periodEnd).param("th", threshold)
                .param("u", access.userId).update()
        } catch (e: DataIntegrityViolationException) {
            if (sqlState(e) == "23P01") {
                throw ConflictException("An active budget already covers this category, currency and period", "BUDGET_OVERLAP")
            }
            throw e
        }
        recordRevision(orgId, id, 0, "CREATED", access.userId, null, null, BudgetTerms(name, amount.amountMinor, input.periodStart, input.periodEnd, threshold))
        audit.record(AuditEntry("budget.created", actorUserId = access.userId, organizationId = orgId, objectType = "budget", objectId = id.toString(),
            metadata = mapOf("categoryId" to input.categoryId.toString(), "currency" to currency, "amountMinor" to amount.amountMinor,
                "periodStart" to input.periodStart.toString(), "periodEnd" to input.periodEnd.toString())))
        return load(orgId, id)
    }

    @Transactional
    fun archive(orgId: UUID, id: UUID) {
        val access = guard.require(orgId, Permission.BUDGET_MANAGE)
        val (_, terms) = lockTerms(orgId, id) ?: throw NotFoundException("Budget not found")
        val version = jdbc.sql(
            "UPDATE budget SET archived_at = now(), updated_at = now(), version = version + 1 WHERE id = :id AND organization_id = :org AND archived_at IS NULL RETURNING version",
        ).param("id", id).param("org", orgId).query(Long::class.java).single()
        recordRevision(orgId, id, version, "ARCHIVED", access.userId, null, terms, terms)
        audit.record(AuditEntry("budget.archived", actorUserId = access.userId, organizationId = orgId, objectType = "budget", objectId = id.toString()))
    }

    /**
     * Revises a budget under optimistic concurrency. Category and currency never change (that would be another budget).
     * Lowering the amount below what expenses already use (submitted, approved and paid, in the new period) is refused
     * unless [BudgetChange.allowBelowUsage]: BUDGET_BELOW_USAGE. The overlap rule still holds: BUDGET_OVERLAP.
     */
    @Transactional
    fun update(orgId: UUID, id: UUID, expectedVersion: Long, change: BudgetChange): BudgetView {
        val access = guard.require(orgId, Permission.BUDGET_MANAGE)
        val (row, before) = lockTerms(orgId, id) ?: throw NotFoundException("Budget not found")
        if (row.version != expectedVersion) throw ConflictException("The budget was modified concurrently. Reload and retry.", "CONCURRENT_MODIFICATION")
        val name = change.name?.trim()?.also { if (it.isEmpty() || it.length > 120) throw ValidationException("name must be 1-120 characters") } ?: before.name
        val amountMinor = change.amount?.let { Money.fromDecimal(it, row.currency).amountMinor } ?: before.amountMinor
        if (amountMinor <= 0) throw ValidationException("amount must be positive", code = "INVALID_AMOUNT")
        val start = change.periodStart ?: before.periodStart
        val end = change.periodEnd ?: before.periodEnd
        if (end.isBefore(start)) throw ValidationException("periodEnd must not be before periodStart", code = "INVALID_PERIOD")
        if (start.plusDays(366).isBefore(end)) throw ValidationException("A budget period cannot exceed 366 days", code = "PERIOD_TOO_LARGE")
        val threshold = change.warningThresholdPct ?: before.warningThresholdPct
        if (threshold !in 1..100) throw ValidationException("warningThresholdPct must be 1-100")
        val reason = change.reason?.trim()?.takeIf { it.isNotEmpty() }
        if ((reason?.length ?: 0) > 500) throw ValidationException("Reason exceeds 500 characters")
        val after = BudgetTerms(name, amountMinor, start, end, threshold)
        if (after == before) return load(orgId, id)
        val financial = after.amountMinor != before.amountMinor || after.periodStart != before.periodStart || after.periodEnd != before.periodEnd
        if (financial && reason == null) throw ValidationException("A reason is required to change the amount or the period", code = "REASON_REQUIRED")

        val used = jdbc.sql(
            """
            SELECT COALESCE(sum(amount_minor), 0) FROM expense
            WHERE organization_id = :org AND category_id = :cat AND currency = :cur AND expense_date BETWEEN :ps AND :pe
              AND status IN ('SUBMITTED', 'APPROVED', 'PAID')
            """.trimIndent(),
        ).param("org", orgId).param("cat", row.categoryId).param("cur", row.currency).param("ps", start).param("pe", end)
            .query(BigDecimal::class.java).single()
        val belowUsage = BigDecimal.valueOf(amountMinor) < used
        if (belowUsage && !change.allowBelowUsage) {
            throw ConflictException("Expenses already use $used (minor units) of this budget, more than the new amount $amountMinor", "BUDGET_BELOW_USAGE")
        }
        val version = try {
            jdbc.sql(
                """
                UPDATE budget SET name = :n, amount_minor = :a, period_start = :ps, period_end = :pe, warning_threshold_pct = :th,
                       updated_at = now(), version = version + 1
                WHERE id = :id AND organization_id = :org AND version = :v AND archived_at IS NULL
                RETURNING version
                """.trimIndent(),
            ).param("n", name).param("a", amountMinor).param("ps", start).param("pe", end).param("th", threshold)
                .param("id", id).param("org", orgId).param("v", expectedVersion).query(Long::class.java).single()
        } catch (e: DataIntegrityViolationException) {
            if (sqlState(e) == "23P01") throw ConflictException("An active budget already covers this category, currency and period", "BUDGET_OVERLAP")
            throw e
        }
        recordRevision(orgId, id, version, "UPDATED", access.userId, reason, before, after)
        audit.record(AuditEntry("budget.updated", actorUserId = access.userId, organizationId = orgId, objectType = "budget", objectId = id.toString(),
            metadata = mapOf("version" to version, "amountMinorFrom" to before.amountMinor, "amountMinorTo" to amountMinor,
                "periodFrom" to "${before.periodStart}/${before.periodEnd}", "periodTo" to "$start/$end", "reason" to reason,
                "belowUsageAccepted" to belowUsage)))
        return load(orgId, id)
    }

    /** Revisions, newest first. Budgets created before V2 start their history at their first revision. */
    @Transactional(readOnly = true)
    fun history(orgId: UUID, id: UUID): List<BudgetRevisionView> {
        guard.require(orgId, Permission.BUDGET_READ)
        load(orgId, id)
        return jdbc.sql(
            """
            SELECT r.version, r.change, r.changed_at, r.changed_by, u.first_name || ' ' || u.last_name AS author, r.reason,
                   CAST(r.previous AS text) AS previous, CAST(r.current AS text) AS current
            FROM budget_revision r JOIN app_user u ON u.id = r.changed_by
            WHERE r.organization_id = :org AND r.budget_id = :id ORDER BY r.changed_at DESC, r.version DESC LIMIT 200
            """.trimIndent(),
        ).param("org", orgId).param("id", id).query { rs, _ ->
            BudgetRevisionView(rs.getLong("version"), rs.getString("change"), rs.getTimestamp("changed_at").toInstant(),
                rs.getObject("changed_by", UUID::class.java), rs.getString("author"), rs.getString("reason"),
                rs.getString("previous")?.let { Json.mapper.readValue<BudgetTerms>(it) }, Json.mapper.readValue<BudgetTerms>(rs.getString("current")))
        }.list()
    }

    private data class BudgetRow(val version: Long, val categoryId: UUID, val currency: String)

    /** Locks an active budget (serialized with expense approvals, which lock it too) and returns its current terms. */
    private fun lockTerms(orgId: UUID, id: UUID): Pair<BudgetRow, BudgetTerms>? = jdbc.sql(
        """
        SELECT version, category_id, currency, name, amount_minor, period_start, period_end, warning_threshold_pct
        FROM budget WHERE id = :id AND organization_id = :org AND archived_at IS NULL FOR UPDATE
        """.trimIndent(),
    ).param("id", id).param("org", orgId).query { rs, _ ->
        BudgetRow(rs.getLong("version"), rs.getObject("category_id", UUID::class.java), rs.getString("currency")) to
            BudgetTerms(rs.getString("name"), rs.getLong("amount_minor"), rs.getObject("period_start", LocalDate::class.java),
                rs.getObject("period_end", LocalDate::class.java), rs.getInt("warning_threshold_pct"))
    }.optional().orElse(null)

    private fun recordRevision(orgId: UUID, id: UUID, version: Long, change: String, actor: UUID, reason: String?, previous: BudgetTerms?, current: BudgetTerms) {
        jdbc.sql(
            """
            INSERT INTO budget_revision (id, organization_id, budget_id, version, change, changed_by, reason, previous, current)
            VALUES (:rid, :org, :id, :v, :c, :u, :r, CAST(:prev AS jsonb), CAST(:cur AS jsonb))
            """.trimIndent(),
        ).param("rid", UUID.randomUUID()).param("org", orgId).param("id", id).param("v", version).param("c", change).param("u", actor)
            .param("r", reason).param("prev", previous?.let { Json.write(it) }).param("cur", Json.write(current)).update()
    }

    @Transactional(readOnly = true)
    fun get(orgId: UUID, id: UUID): BudgetView {
        guard.require(orgId, Permission.BUDGET_READ)
        return load(orgId, id)
    }

    /** Active budgets, optionally only those whose period contains [activeOn]. Bounded to 500. */
    @Transactional(readOnly = true)
    fun list(orgId: UUID, activeOn: LocalDate?): List<BudgetView> {
        guard.require(orgId, Permission.BUDGET_READ)
        val filter = if (activeOn != null) " AND b.period_start <= :d AND b.period_end >= :d" else ""
        var q = jdbc.sql("$SELECT WHERE b.organization_id = :org AND b.archived_at IS NULL$filter ORDER BY b.period_start DESC, b.name LIMIT 500")
            .param("org", orgId)
        if (activeOn != null) q = q.param("d", activeOn)
        return q.query { rs, _ -> map(rs) }.list()
    }

    /**
     * Locks the active budget covering ([categoryId], [currency], [date]) so concurrent approvals
     * against the same budget are serialized, and returns it with its current consumption.
     */
    internal fun lockCovering(orgId: UUID, categoryId: UUID, currency: String, date: LocalDate): Pair<BudgetLock, BudgetUsage>? {
        val b = jdbc.sql(
            """
            SELECT id, amount_minor, period_start, period_end, warning_threshold_pct FROM budget
            WHERE organization_id = :org AND category_id = :cat AND currency = :cur AND archived_at IS NULL
              AND period_start <= :d AND period_end >= :d
            FOR UPDATE
            """.trimIndent(),
        ).param("org", orgId).param("cat", categoryId).param("cur", currency).param("d", date)
            .query { rs, _ -> BudgetLock(rs.getObject(1, UUID::class.java), rs.getLong(2), rs.getObject(3, LocalDate::class.java), rs.getObject(4, LocalDate::class.java), rs.getInt(5)) }
            .optional().orElse(null) ?: return null
        val (consumed, committed) = jdbc.sql(
            """
            SELECT COALESCE(sum(amount_minor) FILTER (WHERE status IN ('APPROVED', 'PAID')), 0),
                   COALESCE(sum(amount_minor) FILTER (WHERE status = 'SUBMITTED'), 0)
            FROM expense WHERE organization_id = :org AND category_id = :cat AND currency = :cur
              AND expense_date BETWEEN :ps AND :pe
            """.trimIndent(),
        ).param("org", orgId).param("cat", categoryId).param("cur", currency).param("ps", b.periodStart).param("pe", b.periodEnd)
            .query { rs, _ -> rs.getBigDecimal(1) to rs.getBigDecimal(2) }.single()
        return b to BudgetUsage(b.amountMinor, consumed, committed, b.warningThresholdPct)
    }

    private fun load(orgId: UUID, id: UUID): BudgetView =
        jdbc.sql("$SELECT WHERE b.id = :id AND b.organization_id = :org").param("id", id).param("org", orgId)
            .query { rs, _ -> map(rs) }.optional().orElseThrow { NotFoundException("Budget not found") }

    private fun map(rs: ResultSet): BudgetView {
        val usage = BudgetUsage(rs.getLong("amount_minor"), rs.getBigDecimal("consumed"), rs.getBigDecimal("committed"), rs.getInt("warning_threshold_pct"))
        return BudgetView(
            rs.getObject("id", UUID::class.java), rs.getString("name"), rs.getObject("category_id", UUID::class.java), rs.getString("category_name"),
            rs.getString("currency"), rs.getLong("amount_minor"), rs.getObject("period_start", LocalDate::class.java),
            rs.getObject("period_end", LocalDate::class.java), rs.getInt("warning_threshold_pct"), usage.consumedMinor, usage.committedMinor,
            usage.remainingMinor, usage.utilisationBasisPoints, usage.health, rs.getTimestamp("created_at").toInstant(), rs.getLong("version"),
            usage.availableMinor,
        )
    }

    companion object {
        // Consumption is computed from expenses on read (no denormalised counter to drift).
        private val SELECT = """
            SELECT b.id, b.name, b.category_id, c.name AS category_name, b.currency, b.amount_minor, b.period_start, b.period_end,
                   b.warning_threshold_pct, b.created_at, b.version,
                   COALESCE((SELECT sum(e.amount_minor) FROM expense e WHERE e.organization_id = b.organization_id AND e.category_id = b.category_id
                       AND e.currency = b.currency AND e.expense_date BETWEEN b.period_start AND b.period_end AND e.status IN ('APPROVED', 'PAID')), 0) AS consumed,
                   COALESCE((SELECT sum(e.amount_minor) FROM expense e WHERE e.organization_id = b.organization_id AND e.category_id = b.category_id
                       AND e.currency = b.currency AND e.expense_date BETWEEN b.period_start AND b.period_end AND e.status = 'SUBMITTED'), 0) AS committed
            FROM budget b JOIN transaction_category c ON c.id = b.category_id
        """.trimIndent()

        private fun sqlState(e: Throwable): String? {
            var c: Throwable? = e
            while (c != null) {
                if (c is SQLException && c.sqlState != null) return c.sqlState
                c = c.cause
            }
            return null
        }
    }
}

/**
 * The category must exist in the organization, be active, and be usable for expenses. FOR SHARE (in the caller's
 * transaction) makes a concurrent archive of the category wait, or makes this check see it.
 */
internal fun requireExpenseCategory(jdbc: JdbcClient, orgId: UUID, categoryId: UUID) {
    val kind = jdbc.sql("SELECT kind FROM transaction_category WHERE id = :id AND organization_id = :org AND archived_at IS NULL FOR SHARE")
        .param("id", categoryId).param("org", orgId).query(String::class.java).optional().orElse(null)
        ?: throw ValidationException("Category not found", code = "INVALID_CATEGORY")
    if (kind == "INCOME") throw ValidationException("An income category cannot be used for expenses or budgets", code = "INVALID_CATEGORY")
}
