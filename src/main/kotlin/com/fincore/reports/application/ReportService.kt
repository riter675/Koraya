package com.fincore.reports.application

import com.fincore.shared.events.ProductEvents
import com.fincore.shared.events.ProductEvent
import com.fincore.audit.application.AuditEntry
import com.fincore.audit.application.AuditService
import com.fincore.authorization.AccessGuard
import com.fincore.authorization.Permission
import com.fincore.reports.domain.AccountReconciliation
import com.fincore.reports.domain.CashFlowBucket
import com.fincore.reports.domain.CashFlowReport
import com.fincore.reports.domain.CashFlowSeries
import com.fincore.reports.domain.CategoryBreakdownReport
import com.fincore.reports.domain.ExpenseBasis
import com.fincore.reports.domain.ExportFormat
import com.fincore.reports.domain.Granularity
import com.fincore.reports.domain.RawCategoryRow
import com.fincore.reports.domain.ReconciliationReport
import com.fincore.reports.domain.ReportNature
import com.fincore.reports.domain.ReportPeriod
import com.fincore.reports.domain.ReportTable
import com.fincore.reports.domain.add
import com.fincore.reports.domain.breakdown
import com.fincore.reports.domain.reconciliationTotals
import com.fincore.reports.domain.share
import com.fincore.reports.domain.totalsOf
import com.fincore.shared.domain.BusinessRuleException
import com.fincore.shared.domain.CurrencyCodes
import com.fincore.shared.domain.NotFoundException
import com.fincore.shared.domain.ValidationException
import org.springframework.jdbc.core.RowCallbackHandler
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Isolation
import org.springframework.transaction.annotation.Transactional
import java.math.BigDecimal
import java.sql.Date
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

enum class ReportKind(val slug: String) {
    CASH_FLOW("cash-flow"), EXPENSES_BY_CATEGORY("expenses-by-category"), REVENUE_BY_CATEGORY("revenue-by-category"), RECONCILIATION("reconciliation"),
}

/** Common filters. [currency] is upper-cased by the caller; [accountId] narrows registry-based reports to one account. */
data class ReportQuery(
    val from: LocalDate?, val to: LocalDate?, val currency: String? = null, val accountId: UUID? = null,
    /** Flow reports skip INTERNAL_BOOKS accounts unless asked (or unless [accountId] names one): books mirror bank flows. */
    val includeInternalBooks: Boolean = false,
)

/**
 * Read-only aggregate reports (REP-001..004). Every figure is computed from the stored facts at request
 * time, in a single REPEATABLE READ snapshot so a report is internally consistent, in exact integer
 * minor units per currency. Reports are labelled with their [ReportNature]: they are not verified balances.
 */
@Service
class ReportService(
    private val named: NamedParameterJdbcTemplate,
    private val guard: AccessGuard,
    private val audit: AuditService,
    private val product: ProductEvents,
) {
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    fun cashFlow(orgId: UUID, q: ReportQuery, granularity: Granularity): CashFlowReport {
        guard.require(orgId, Permission.REPORT_READ)
        return buildCashFlow(orgId, q, granularity)
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    fun expensesByCategory(orgId: UUID, q: ReportQuery, basis: ExpenseBasis): CategoryBreakdownReport {
        guard.require(orgId, Permission.REPORT_READ)
        return buildExpenses(orgId, q, basis)
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    fun revenueByCategory(orgId: UUID, q: ReportQuery): CategoryBreakdownReport {
        guard.require(orgId, Permission.REPORT_READ)
        return buildRevenue(orgId, q)
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    fun reconciliation(orgId: UUID, q: ReportQuery): ReconciliationReport {
        guard.require(orgId, Permission.REPORT_READ)
        return buildReconciliation(orgId, q)
    }

    /**
     * Builds the report as a table for download. Requires REPORT_EXPORT (a file leaves the platform) and
     * records `report.exported` in the same transaction: if the audit write fails, nothing is returned.
     */
    @Transactional(isolation = Isolation.REPEATABLE_READ)
    fun export(orgId: UUID, kind: ReportKind, q: ReportQuery, format: ExportFormat, granularity: Granularity, basis: ExpenseBasis): ReportTable {
        val access = guard.require(orgId, Permission.REPORT_EXPORT)
        val table = when (kind) {
            ReportKind.CASH_FLOW -> ReportTables.cashFlow(buildCashFlow(orgId, q, granularity))
            ReportKind.EXPENSES_BY_CATEGORY -> ReportTables.categories(buildExpenses(orgId, q, basis), kind.slug)
            ReportKind.REVENUE_BY_CATEGORY -> ReportTables.categories(buildRevenue(orgId, q), kind.slug)
            ReportKind.RECONCILIATION -> ReportTables.reconciliation(buildReconciliation(orgId, q))
        }
        audit.record(AuditEntry("report.exported", actorUserId = access.userId, organizationId = orgId, objectType = "report", objectId = kind.slug,
            metadata = mapOf("format" to format.name, "from" to q.from?.toString(), "to" to q.to?.toString(), "rows" to table.rows.size,
                "accountId" to q.accountId?.toString(), "currency" to q.currency)))
        product.record(ProductEvent.REPORT_EXPORTED, orgId, access.userId)
        return table
    }

    // ---------------- builders (authorization already checked) ----------------

    private fun buildCashFlow(orgId: UUID, q: ReportQuery, granularity: Granularity): CashFlowReport {
        val period = ReportPeriod.of(q.from, q.to, granularity.maxSpanDays)
        val p = params(orgId, q, period)
        val filter = registryFilter(orgId, q, p)
        // granularity.sqlUnit is an enum constant, not user input. Dates are truncated as `timestamp` (not
        // timestamptz) so bucket boundaries never depend on the session time zone.
        val unit = granularity.sqlUnit
        val rows = named.query(
            """
            WITH buckets AS (
                SELECT CAST(g AS date) AS b
                FROM generate_series(date_trunc('$unit', CAST(:from AS timestamp)), CAST(:to AS timestamp), interval '1 $unit') g
            ), flows AS (
                SELECT t.currency, CAST(date_trunc('$unit', CAST(t.booking_date AS timestamp)) AS date) AS b, count(*) AS n,
                       coalesce(sum(t.amount_minor) FILTER (WHERE t.amount_minor > 0), 0) AS inflow,
                       coalesce(sum(t.amount_minor) FILTER (WHERE t.amount_minor < 0), 0) AS outflow
                FROM financial_transaction t
                WHERE $filter
                GROUP BY 1, 2
            ), currencies AS (SELECT DISTINCT currency FROM flows)
            SELECT c.currency, bk.b, coalesce(f.n, 0) AS n, coalesce(f.inflow, 0) AS inflow, coalesce(f.outflow, 0) AS outflow
            FROM currencies c CROSS JOIN buckets bk
            LEFT JOIN flows f ON f.currency = c.currency AND f.b = bk.b
            ORDER BY c.currency, bk.b
            """.trimIndent(), p,
        ) { rs, _ ->
            val start = rs.getDate("b").toLocalDate()
            val inflow = exact(rs.getBigDecimal("inflow"))
            val outflow = exact(rs.getBigDecimal("outflow"))
            rs.getString("currency") to CashFlowBucket(
                maxOf(start, period.from), minOf(bucketEnd(start, granularity), period.to), rs.getLong("n"), inflow, outflow, add(inflow, outflow),
            )
        }
        val series = rows.groupBy({ it.first }, { it.second }).map { (cur, buckets) -> CashFlowSeries(cur, totalsOf(buckets), buckets) }
        return CashFlowReport(ReportNature.IMPORTED_FLOWS_NOT_A_VERIFIED_BALANCE, period.from, period.to, granularity, q.accountId, flowScope(q), Instant.now(), series)
    }

    private fun buildExpenses(orgId: UUID, q: ReportQuery, basis: ExpenseBasis): CategoryBreakdownReport {
        val period = ReportPeriod.of(q.from, q.to)
        val p = params(orgId, q, period)
        val rows = when (basis) {
            ExpenseBasis.IMPORTED_DEBITS -> registryByCategory(orgId, q, p, "t.amount_minor < 0", "-t.amount_minor")
            ExpenseBasis.APPROVED_EXPENSES -> {
                if (q.accountId != null) throw ValidationException("accountId only applies to the IMPORTED_DEBITS basis")
                val cur = if (q.currency != null) "AND e.currency = :cur" else ""
                named.query(
                    """
                    SELECT e.currency, e.category_id, c.name, count(*) AS n, sum(e.amount_minor) AS amount
                    FROM expense e
                    LEFT JOIN transaction_category c ON c.id = e.category_id AND c.organization_id = e.organization_id
                    WHERE e.organization_id = :org AND e.status IN ('APPROVED', 'PAID')
                      AND e.expense_date BETWEEN :from AND :to $cur
                    GROUP BY e.currency, e.category_id, c.name
                    ORDER BY e.currency, amount DESC, c.name NULLS LAST
                    """.trimIndent(), p,
                ) { rs, _ -> raw(rs) }
            }
        }
        val nature = if (basis == ExpenseBasis.APPROVED_EXPENSES) ReportNature.RECORDED_EXPENSES_NOT_AUDITED else ReportNature.IMPORTED_FLOWS_NOT_A_VERIFIED_BALANCE
        return CategoryBreakdownReport(nature, basis.name, period.from, period.to, q.accountId,
            basis == ExpenseBasis.IMPORTED_DEBITS && flowScope(q), Instant.now(), breakdown(rows))
    }

    private fun buildRevenue(orgId: UUID, q: ReportQuery): CategoryBreakdownReport {
        val period = ReportPeriod.of(q.from, q.to)
        val rows = registryByCategory(orgId, q, params(orgId, q, period), "t.amount_minor > 0", "t.amount_minor")
        return CategoryBreakdownReport(ReportNature.IMPORTED_FLOWS_NOT_A_VERIFIED_BALANCE, "IMPORTED_CREDITS", period.from, period.to, q.accountId,
            flowScope(q), Instant.now(), breakdown(rows))
    }

    /** [sign] and [amountExpr] are constants chosen by the callers above, never user input. */
    private fun registryByCategory(orgId: UUID, q: ReportQuery, p: MapSqlParameterSource, sign: String, amountExpr: String): List<RawCategoryRow> {
        val filter = registryFilter(orgId, q, p)
        return named.query(
            """
            SELECT t.currency, t.category_id, c.name, count(*) AS n, sum($amountExpr) AS amount
            FROM financial_transaction t
            LEFT JOIN transaction_category c ON c.id = t.category_id AND c.organization_id = t.organization_id
            WHERE $filter AND $sign
            GROUP BY t.currency, t.category_id, c.name
            ORDER BY t.currency, amount DESC, c.name NULLS LAST
            """.trimIndent(), p,
        ) { rs, _ -> raw(rs) }
    }

    private fun buildReconciliation(orgId: UUID, q: ReportQuery): ReconciliationReport {
        val period = ReportPeriod.of(q.from, q.to)
        val p = params(orgId, q, period)
        // Both sides of a reconciliation matter here, so INTERNAL_BOOKS accounts are always included.
        val filter = registryFilter(orgId, q.copy(includeInternalBooks = true), p)
        val exceptions = mutableMapOf<UUID, MutableMap<String, Long>>()
        named.query(
            """
            SELECT t.account_id, x.type, count(*) AS n
            FROM reconciliation_exception x
            JOIN financial_transaction t ON t.id = x.transaction_id AND t.organization_id = x.organization_id
            WHERE x.organization_id = :org AND x.status = 'OPEN' AND $filter
            GROUP BY t.account_id, x.type
            """.trimIndent(), p,
            RowCallbackHandler { rs -> exceptions.getOrPut(rs.getObject(1, UUID::class.java)) { sortedMapOf() }[rs.getString(2)] = rs.getLong(3) })

        val accounts = named.query(
            """
            SELECT t.account_id, a.name, s.type AS source_type, t.currency, count(*) AS n,
                   count(*) FILTER (WHERE st.reconciled) AS rec_n,
                   coalesce(sum(abs(t.amount_minor)) FILTER (WHERE st.reconciled), 0) AS rec_amount,
                   coalesce(sum(abs(t.amount_minor)) FILTER (WHERE NOT st.reconciled), 0) AS unrec_amount,
                   count(*) FILTER (WHERE NOT st.reconciled AND st.pending) AS pending
            FROM financial_transaction t
            JOIN financial_account a ON a.id = t.account_id
            JOIN financial_source s ON s.id = a.source_id
            -- Match status per transaction computed once as a set and hash-joined (ADR-0017): a correlated
            -- EXISTS with an OR per row cost 2.6 s for one year at 500 000 transactions.
            LEFT JOIN (
                SELECT tx, bool_or(status = 'CONFIRMED') AS reconciled, bool_or(status = 'PROPOSED') AS pending
                FROM (SELECT statement_transaction_id AS tx, status FROM reconciliation_match
                      WHERE organization_id = :org AND status IN ('CONFIRMED', 'PROPOSED')
                      UNION ALL
                      SELECT book_transaction_id, status FROM reconciliation_match
                      WHERE organization_id = :org AND status IN ('CONFIRMED', 'PROPOSED')) both_sides
                GROUP BY tx
            ) st0 ON st0.tx = t.id
            CROSS JOIN LATERAL (SELECT coalesce(st0.reconciled, false) AS reconciled, coalesce(st0.pending, false) AS pending) st
            WHERE $filter
            GROUP BY t.account_id, a.name, s.type, t.currency
            ORDER BY a.name, t.account_id, t.currency
            """.trimIndent(), p,
        ) { rs, _ ->
            val id = rs.getObject("account_id", UUID::class.java)
            val n = rs.getLong("n")
            val rec = rs.getLong("rec_n")
            AccountReconciliation(
                id, rs.getString("name"), rs.getString("source_type"), rs.getString("currency"), n, rec, n - rec,
                exact(rs.getBigDecimal("rec_amount")), exact(rs.getBigDecimal("unrec_amount")), rs.getLong("pending"),
                exceptions[id] ?: emptyMap(), share(rec, n),
            )
        }
        return ReconciliationReport(ReportNature.RECONCILIATION_STATE_AT_GENERATION_TIME, period.from, period.to, q.accountId, Instant.now(),
            reconciliationTotals(accounts), accounts)
    }

    // ---------------- helpers ----------------

    private fun params(orgId: UUID, q: ReportQuery, period: ReportPeriod): MapSqlParameterSource {
        if (q.currency != null && !CurrencyCodes.isValid(q.currency)) throw ValidationException("Invalid currency", code = "INVALID_CURRENCY")
        return MapSqlParameterSource("org", orgId).addValue("from", Date.valueOf(period.from)).addValue("to", Date.valueOf(period.to))
            .addValue("cur", q.currency).addValue("acc", q.accountId)
    }

    /** WHERE fragment over `financial_transaction t`; checks that the account belongs to the organization. */
    private fun registryFilter(orgId: UUID, q: ReportQuery, p: MapSqlParameterSource): String {
        val clauses = mutableListOf("t.organization_id = :org", "t.booking_date BETWEEN :from AND :to")
        if (q.currency != null) clauses += "t.currency = :cur"
        if (q.accountId != null) {
            val known = named.queryForObject("SELECT count(*) FROM financial_account WHERE id = :acc AND organization_id = :org", p, Long::class.java)!!
            if (known == 0L) throw NotFoundException("Account not found")
            clauses += "t.account_id = :acc"
        } else if (!q.includeInternalBooks) {
            clauses += "NOT EXISTS (SELECT 1 FROM financial_account fa JOIN financial_source fs ON fs.id = fa.source_id " +
                "WHERE fa.id = t.account_id AND fs.type = 'INTERNAL_BOOKS')"
        }
        return clauses.joinToString(" AND ")
    }

    /** Whether INTERNAL_BOOKS flows are part of the figures: always when one account is named. */
    private fun flowScope(q: ReportQuery) = q.accountId != null || q.includeInternalBooks

    private fun raw(rs: java.sql.ResultSet) = RawCategoryRow(
        rs.getString(1), rs.getObject(2, UUID::class.java), rs.getString(3), rs.getLong(4), exact(rs.getBigDecimal(5)),
    )

    private fun bucketEnd(start: LocalDate, g: Granularity): LocalDate = when (g) {
        Granularity.DAY -> start
        Granularity.WEEK -> start.plusDays(6)
        Granularity.MONTH -> start.plusMonths(1).minusDays(1)
    }

    // SUM(bigint) is NUMERIC in PostgreSQL: converted exactly, never through floating point.
    private fun exact(v: BigDecimal): Long = try { v.longValueExact() } catch (e: ArithmeticException) {
        throw BusinessRuleException("Aggregate exceeds the supported range", "AGGREGATE_OVERFLOW")
    }
}
