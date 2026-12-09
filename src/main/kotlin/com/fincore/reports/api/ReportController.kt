package com.fincore.reports.api

import com.fincore.reports.application.ReportKind
import com.fincore.reports.application.ReportQuery
import com.fincore.reports.application.ReportService
import com.fincore.reports.domain.CashFlowReport
import com.fincore.reports.domain.CategoryBreakdownReport
import com.fincore.reports.domain.ExpenseBasis
import com.fincore.reports.domain.ExportFormat
import com.fincore.reports.domain.Granularity
import com.fincore.reports.domain.ReconciliationReport
import com.fincore.reports.infrastructure.ReportFileWriter
import com.fincore.shared.domain.NotFoundException
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.tags.Tag
import jakarta.servlet.http.HttpServletResponse
import org.springframework.format.annotation.DateTimeFormat
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.time.LocalDate
import java.util.UUID

@RestController
@RequestMapping("/api/v1/organizations/{orgId}/reports")
@Tag(name = "Reports", description = "Aggregates of imported and recorded data. Not verified balances, not accounting statements.")
class ReportController(private val service: ReportService) {

    private fun query(from: LocalDate?, to: LocalDate?, currency: String?, accountId: UUID?, includeInternalBooks: Boolean = false) =
        ReportQuery(from, to, currency?.uppercase(), accountId, includeInternalBooks)

    @GetMapping("/cash-flow")
    @Operation(summary = "Imported inflows and outflows per period and currency, empty periods included")
    fun cashFlow(
        @PathVariable orgId: UUID,
        @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) from: LocalDate?,
        @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) to: LocalDate?,
        @RequestParam(defaultValue = "MONTH") granularity: Granularity,
        @RequestParam currency: String?, @RequestParam accountId: UUID?,
        @RequestParam(defaultValue = "false") includeInternalBooks: Boolean,
    ): CashFlowReport = service.cashFlow(orgId, query(from, to, currency, accountId, includeInternalBooks), granularity)

    @GetMapping("/expenses-by-category")
    @Operation(summary = "Spending per category, from imported debits or from approved/paid expenses")
    fun expenses(
        @PathVariable orgId: UUID,
        @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) from: LocalDate?,
        @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) to: LocalDate?,
        @RequestParam(defaultValue = "IMPORTED_DEBITS") basis: ExpenseBasis,
        @RequestParam currency: String?, @RequestParam accountId: UUID?,
        @RequestParam(defaultValue = "false") includeInternalBooks: Boolean,
    ): CategoryBreakdownReport = service.expensesByCategory(orgId, query(from, to, currency, accountId, includeInternalBooks), basis)

    @GetMapping("/revenue-by-category")
    @Operation(summary = "Imported credits per category")
    fun revenue(
        @PathVariable orgId: UUID,
        @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) from: LocalDate?,
        @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) to: LocalDate?,
        @RequestParam currency: String?, @RequestParam accountId: UUID?,
        @RequestParam(defaultValue = "false") includeInternalBooks: Boolean,
    ): CategoryBreakdownReport = service.revenueByCategory(orgId, query(from, to, currency, accountId, includeInternalBooks))

    @GetMapping("/reconciliation")
    @Operation(summary = "Reconciliation state per account for transactions booked in the period")
    fun reconciliation(
        @PathVariable orgId: UUID,
        @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) from: LocalDate?,
        @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) to: LocalDate?,
        @RequestParam currency: String?, @RequestParam accountId: UUID?,
    ): ReconciliationReport = service.reconciliation(orgId, query(from, to, currency, accountId))

    @GetMapping("/{report}/export", produces = ["text/csv", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"])
    @Operation(summary = "Download a report as CSV or XLSX (requires REPORT_EXPORT; audited)")
    fun export(
        @PathVariable orgId: UUID, @PathVariable report: String,
        @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) from: LocalDate?,
        @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) to: LocalDate?,
        @RequestParam(defaultValue = "CSV") format: ExportFormat,
        @RequestParam(defaultValue = "MONTH") granularity: Granularity,
        @RequestParam(defaultValue = "IMPORTED_DEBITS") basis: ExpenseBasis,
        @RequestParam currency: String?, @RequestParam accountId: UUID?,
        @RequestParam(defaultValue = "false") includeInternalBooks: Boolean,
        response: HttpServletResponse,
    ) {
        val kind = ReportKind.entries.firstOrNull { it.slug == report } ?: throw NotFoundException("Unknown report")
        val q = query(from, to, currency, accountId, includeInternalBooks)
        // Everything that can fail with a Problem Details answer (access, validation, audit) happens before
        // the first byte of the file is written.
        val table = service.export(orgId, kind, q, format, granularity, basis)
        response.contentType = format.contentType
        response.setHeader("Content-Disposition", "attachment; filename=\"${kind.slug}_${q.from}_${q.to}.${format.extension}\"")
        response.setHeader("Cache-Control", "no-store")
        response.setHeader("X-Report-Nature", table.about.first { it.first == "nature" }.second)
        ReportFileWriter.write(table, format, response.outputStream)
    }
}
