package com.fincore.reports.domain

import com.fincore.shared.domain.BusinessRuleException
import com.fincore.shared.domain.ValidationException
import java.math.BigDecimal
import java.math.RoundingMode
import java.time.Instant
import java.time.LocalDate
import java.time.temporal.ChronoUnit
import java.util.UUID

/**
 * What a report's figures are. Reports aggregate IMPORTED, unverified facts or internally recorded
 * workflow data: none of them is an authoritative balance, a statutory statement or an audited figure.
 */
enum class ReportNature {
    IMPORTED_FLOWS_NOT_A_VERIFIED_BALANCE,
    RECORDED_EXPENSES_NOT_AUDITED,
    RECONCILIATION_STATE_AT_GENERATION_TIME,
}

/** Bucket size of a time series; [sqlUnit] is a fixed literal, never user input. */
enum class Granularity(val sqlUnit: String, val maxSpanDays: Long) {
    DAY("day", 366),
    WEEK("week", 3 * 366),
    MONTH("month", MAX_SPAN_DAYS),
}

/** Source of an expense breakdown: bank-side debits, or expenses approved through the workflow. */
enum class ExpenseBasis { IMPORTED_DEBITS, APPROVED_EXPENSES }

enum class ExportFormat(val extension: String, val contentType: String) {
    CSV("csv", "text/csv;charset=UTF-8"),
    XLSX("xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
}

/** Overflow-checked addition: a sum outside the 64-bit range is a 422, never a silent wrap or a 500. */
fun add(a: Long, b: Long): Long = try { Math.addExact(a, b) } catch (e: ArithmeticException) {
    throw BusinessRuleException("Aggregate exceeds the supported range", "AGGREGATE_OVERFLOW")
}

/** Five years, leap days included: the widest period any report accepts. */
const val MAX_SPAN_DAYS = 1827L

/** An inclusive date range, validated once for every report. */
data class ReportPeriod(val from: LocalDate, val to: LocalDate) {
    val days: Long get() = ChronoUnit.DAYS.between(from, to) + 1

    companion object {
        fun of(from: LocalDate?, to: LocalDate?, maxSpanDays: Long = MAX_SPAN_DAYS): ReportPeriod {
            if (from == null || to == null) throw ValidationException("'from' and 'to' are required", code = "INVALID_PERIOD")
            if (from.isAfter(to)) throw ValidationException("'from' must not be after 'to'", code = "INVALID_PERIOD")
            val p = ReportPeriod(from, to)
            if (p.days > maxSpanDays) throw ValidationException("Period exceeds $maxSpanDays days for this report", code = "PERIOD_TOO_LARGE")
            return p
        }
    }
}

// ---------------- cash flow ----------------

data class CashFlowBucket(
    val periodStart: LocalDate, val periodEnd: LocalDate, val transactionCount: Long,
    /** Sum of credits (positive). */
    val inflowMinor: Long,
    /** Sum of debits (negative, same sign convention as the registry). */
    val outflowMinor: Long,
    val netMinor: Long,
)

data class CashFlowSeries(val currency: String, val totals: CashFlowTotals, val buckets: List<CashFlowBucket>)
data class CashFlowTotals(val transactionCount: Long, val inflowMinor: Long, val outflowMinor: Long, val netMinor: Long)

data class CashFlowReport(
    val nature: ReportNature, val from: LocalDate, val to: LocalDate, val granularity: Granularity, val accountId: UUID?,
    /** False by default: INTERNAL_BOOKS accounts mirror bank flows and would count them twice. */
    val includeInternalBooks: Boolean, val generatedAt: Instant,
    /** One series per currency: amounts in different currencies are never added together. */
    val currencies: List<CashFlowSeries>,
)

fun totalsOf(buckets: List<CashFlowBucket>): CashFlowTotals = CashFlowTotals(
    buckets.fold(0L) { a, b -> add(a, b.transactionCount) },
    buckets.fold(0L) { a, b -> add(a, b.inflowMinor) },
    buckets.fold(0L) { a, b -> add(a, b.outflowMinor) },
    buckets.fold(0L) { a, b -> add(a, b.netMinor) },
)

// ---------------- breakdown by category ----------------

data class CategoryLine(
    /** Null for the "uncategorized" line. */
    val categoryId: UUID?, val categoryName: String?, val uncategorized: Boolean,
    val count: Long,
    /** Always positive: money spent (expenses) or received (revenue). */
    val amountMinor: Long,
    /** Share of the currency total in basis points (1/100 of a percent), rounded half-up; lines may not add to exactly 10000. */
    val shareBasisPoints: Int,
)

data class CategorySeries(val currency: String, val count: Long, val totalMinor: Long, val categories: List<CategoryLine>)

data class CategoryBreakdownReport(
    val nature: ReportNature, val basis: String, val from: LocalDate, val to: LocalDate, val accountId: UUID?,
    val includeInternalBooks: Boolean, val generatedAt: Instant, val currencies: List<CategorySeries>,
)

data class RawCategoryRow(val currency: String, val categoryId: UUID?, val categoryName: String?, val count: Long, val amountMinor: Long)

/** Groups raw rows by currency, computes totals and shares. Rows of one currency keep their incoming order. */
fun breakdown(rows: List<RawCategoryRow>): List<CategorySeries> =
    rows.groupBy { it.currency }.toSortedMap().map { (currency, lines) ->
        val total = lines.fold(0L) { a, l -> add(a, l.amountMinor) }
        CategorySeries(
            currency, lines.sumOf { it.count }, total,
            lines.map { CategoryLine(it.categoryId, it.categoryName, it.categoryId == null, it.count, it.amountMinor, share(it.amountMinor, total)) },
        )
    }

fun share(part: Long, total: Long): Int =
    if (total == 0L) 0 else BigDecimal.valueOf(part).multiply(BigDecimal.valueOf(10_000)).divide(BigDecimal.valueOf(total), 0, RoundingMode.HALF_UP).toInt()

// ---------------- reconciliation status ----------------

data class AccountReconciliation(
    val accountId: UUID, val accountName: String, val sourceType: String, val currency: String,
    val transactionCount: Long, val reconciledCount: Long, val unreconciledCount: Long,
    /** Absolute amounts (credits and debits both counted positive). */
    val reconciledAmountMinor: Long, val unreconciledAmountMinor: Long,
    /** Unreconciled transactions that have at least one PROPOSED match awaiting a decision. */
    val pendingProposalCount: Long,
    val openExceptions: Map<String, Long>,
    val reconciliationRateBasisPoints: Int,
)

data class ReconciliationTotals(
    val currency: String, val transactionCount: Long, val reconciledCount: Long, val unreconciledCount: Long,
    val reconciledAmountMinor: Long, val unreconciledAmountMinor: Long, val openExceptionCount: Long, val reconciliationRateBasisPoints: Int,
)

data class ReconciliationReport(
    val nature: ReportNature, val from: LocalDate, val to: LocalDate, val accountId: UUID?, val generatedAt: Instant,
    val totals: List<ReconciliationTotals>, val accounts: List<AccountReconciliation>,
)

fun reconciliationTotals(accounts: List<AccountReconciliation>): List<ReconciliationTotals> =
    accounts.groupBy { it.currency }.toSortedMap().map { (currency, list) ->
        val n = list.sumOf { it.transactionCount }
        val rec = list.sumOf { it.reconciledCount }
        ReconciliationTotals(
            currency, n, rec, list.sumOf { it.unreconciledCount },
            list.fold(0L) { a, x -> add(a, x.reconciledAmountMinor) },
            list.fold(0L) { a, x -> add(a, x.unreconciledAmountMinor) },
            list.sumOf { a -> a.openExceptions.values.sum() }, share(rec, n),
        )
    }

// ---------------- export ----------------

/**
 * A report flattened to rows for CSV/XLSX. Cells are String, Long, BigDecimal, Int, Boolean, LocalDate or null;
 * [about] lists key/value lines describing the figures (nature, period, generation time).
 */
data class ReportTable(val name: String, val columns: List<String>, val rows: List<List<Any?>>, val about: List<Pair<String, String>>)
