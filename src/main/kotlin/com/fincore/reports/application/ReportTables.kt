package com.fincore.reports.application

import com.fincore.reports.domain.CashFlowReport
import com.fincore.reports.domain.CategoryBreakdownReport
import com.fincore.reports.domain.ReconciliationReport
import com.fincore.reports.domain.ReportTable
import com.fincore.shared.domain.CurrencyCodes
import java.math.BigDecimal

/** Flattens reports into rows for CSV/XLSX: amounts appear both in exact minor units and as decimals. */
internal object ReportTables {
    private fun decimal(minor: Long, currency: String): BigDecimal = BigDecimal.valueOf(minor, CurrencyCodes.minorDigits(currency))

    private fun about(nature: String, from: Any, to: Any, generatedAt: Any, vararg extra: Pair<String, String?>) =
        listOf("nature" to nature, "from" to from.toString(), "to" to to.toString(), "generatedAt" to generatedAt.toString()) +
            extra.mapNotNull { (k, v) -> v?.let { k to it } } +
            ("notice" to "Figures aggregate imported or internally recorded data. They are not a verified balance, an accounting statement or an audited figure.")

    fun cashFlow(r: CashFlowReport) = ReportTable(
        "cash-flow",
        listOf("currency", "period_start", "period_end", "transaction_count", "inflow_minor", "outflow_minor", "net_minor", "inflow", "outflow", "net"),
        r.currencies.flatMap { s ->
            s.buckets.map { b ->
                listOf(s.currency, b.periodStart, b.periodEnd, b.transactionCount, b.inflowMinor, b.outflowMinor, b.netMinor,
                    decimal(b.inflowMinor, s.currency), decimal(b.outflowMinor, s.currency), decimal(b.netMinor, s.currency))
            }
        },
        about(r.nature.name, r.from, r.to, r.generatedAt, "granularity" to r.granularity.name, "accountId" to r.accountId?.toString(),
            "includeInternalBooks" to r.includeInternalBooks.toString()),
    )

    fun categories(r: CategoryBreakdownReport, name: String) = ReportTable(
        name,
        listOf("currency", "category_id", "category", "count", "amount_minor", "amount", "share_basis_points"),
        r.currencies.flatMap { s ->
            s.categories.map { c ->
                listOf(s.currency, c.categoryId?.toString(), c.categoryName ?: "(uncategorized)", c.count, c.amountMinor, decimal(c.amountMinor, s.currency), c.shareBasisPoints)
            }
        },
        about(r.nature.name, r.from, r.to, r.generatedAt, "basis" to r.basis, "accountId" to r.accountId?.toString(),
            "includeInternalBooks" to r.includeInternalBooks.toString()),
    )

    fun reconciliation(r: ReconciliationReport) = ReportTable(
        "reconciliation",
        listOf("account_id", "account", "source_type", "currency", "transaction_count", "reconciled_count", "unreconciled_count",
            "reconciled_amount_minor", "unreconciled_amount_minor", "pending_proposal_count", "open_exception_count", "reconciliation_rate_basis_points"),
        r.accounts.map { a ->
            listOf(a.accountId.toString(), a.accountName, a.sourceType, a.currency, a.transactionCount, a.reconciledCount, a.unreconciledCount,
                a.reconciledAmountMinor, a.unreconciledAmountMinor, a.pendingProposalCount, a.openExceptions.values.sum(), a.reconciliationRateBasisPoints)
        },
        about(r.nature.name, r.from, r.to, r.generatedAt, "accountId" to r.accountId?.toString()),
    )
}
