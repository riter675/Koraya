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
import org.springframework.dao.DataIntegrityViolationException
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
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
        audit.record(AuditEntry("budget.created", actorUserId = access.userId, organizationId = orgId, objectType = "budget", objectId = id.toString(),
            metadata = mapOf("categoryId" to input.categoryId.toString(), "currency" to currency, "amountMinor" to amount.amountMinor,
                "periodStart" to input.periodStart.toString(), "periodEnd" to input.periodEnd.toString())))
        return load(orgId, id)
    }

    @Transactional
    fun archive(orgId: UUID, id: UUID) {
        val access = guard.require(orgId, Permission.BUDGET_MANAGE)
        val n = jdbc.sql("UPDATE budget SET archived_at = now() WHERE id = :id AND organization_id = :org AND archived_at IS NULL")
            .param("id", id).param("org", orgId).update()
        if (n == 0) throw NotFoundException("Budget not found")
        audit.record(AuditEntry("budget.archived", actorUserId = access.userId, organizationId = orgId, objectType = "budget", objectId = id.toString()))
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
            usage.remainingMinor, usage.utilisationBasisPoints, usage.health, rs.getTimestamp("created_at").toInstant(),
        )
    }

    companion object {
        // Consumption is computed from expenses on read (no denormalised counter to drift).
        private val SELECT = """
            SELECT b.id, b.name, b.category_id, c.name AS category_name, b.currency, b.amount_minor, b.period_start, b.period_end,
                   b.warning_threshold_pct, b.created_at,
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

/** The category must exist in the organization, be active, and be usable for expenses. */
internal fun requireExpenseCategory(jdbc: JdbcClient, orgId: UUID, categoryId: UUID) {
    val kind = jdbc.sql("SELECT kind FROM transaction_category WHERE id = :id AND organization_id = :org AND archived_at IS NULL")
        .param("id", categoryId).param("org", orgId).query(String::class.java).optional().orElse(null)
        ?: throw ValidationException("Category not found", code = "INVALID_CATEGORY")
    if (kind == "INCOME") throw ValidationException("An income category cannot be used for expenses or budgets", code = "INVALID_CATEGORY")
}
