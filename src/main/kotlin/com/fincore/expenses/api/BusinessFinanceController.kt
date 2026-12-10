package com.fincore.expenses.api

import com.fincore.expenses.application.BudgetChange
import com.fincore.expenses.application.BudgetInput
import com.fincore.expenses.application.BudgetRevisionView
import com.fincore.expenses.application.BudgetService
import com.fincore.expenses.application.BudgetView
import com.fincore.expenses.application.ExpenseFilter
import com.fincore.expenses.application.ExpenseInput
import com.fincore.expenses.application.ExpenseService
import com.fincore.expenses.application.ExpenseView
import com.fincore.expenses.application.PaymentRecord
import com.fincore.expenses.application.SupplierInput
import com.fincore.expenses.application.SupplierService
import com.fincore.expenses.application.SupplierView
import com.fincore.expenses.domain.ExpenseStatus
import com.fincore.shared.idempotency.IdempotencyService
import com.fincore.shared.idempotency.StoredResponse
import com.fincore.shared.infrastructure.Json
import com.fincore.shared.paging.PageRequest
import com.fincore.shared.paging.PageResponse
import com.fincore.shared.security.CurrentPrincipal
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.tags.Tag
import jakarta.validation.Valid
import jakarta.validation.constraints.Digits
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Size
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PatchMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController
import java.math.BigDecimal
import java.time.LocalDate
import com.fincore.shared.api.ifMatchVersion
import java.util.UUID

data class SupplierRequest(
    @field:Size(max = 160) val name: String? = null,
    @field:Size(max = 40) val taxId: String? = null,
    @field:Size(max = 254) val email: String? = null,
    @field:Size(max = 20) val phone: String? = null,
    @field:Size(max = 1000) val notes: String? = null,
) {
    fun toInput() = SupplierInput(name, taxId, email, phone, notes)
}

/** Amounts are decimal strings/numbers in major units ("12500" XOF, "12.50" EUR); never floating point internally. */
data class ExpenseRequest(
    @field:Size(max = 500) val description: String? = null,
    @field:Digits(integer = 16, fraction = 4) val amount: BigDecimal? = null,
    @field:Size(min = 3, max = 3) val currency: String? = null,
    val expenseDate: LocalDate? = null,
    val dueDate: LocalDate? = null,
    @field:Size(max = 100) val invoiceReference: String? = null,
    val supplierId: UUID? = null,
    val categoryId: UUID? = null,
) {
    fun toInput() = ExpenseInput(description, amount, currency, expenseDate, dueDate, invoiceReference, supplierId, categoryId)
}

data class ExpenseApproveRequest(val acknowledgeBudgetOverrun: Boolean = false, @field:Size(max = 500) val reason: String? = null)
data class RejectRequest(@field:NotBlank @field:Size(max = 500) val reason: String?)
data class PaymentRequest(
    @field:NotNull val paidOn: LocalDate?,
    @field:Size(max = 140) val paymentReference: String? = null,
    val transactionId: UUID? = null,
)

/** Category and currency are not editable. Changing amount or period needs a reason (REASON_REQUIRED). */
data class UpdateBudgetRequest(
    @field:Size(min = 1, max = 120) val name: String? = null,
    @field:Digits(integer = 16, fraction = 4) val amount: BigDecimal? = null,
    val periodStart: LocalDate? = null,
    val periodEnd: LocalDate? = null,
    val warningThresholdPct: Int? = null,
    @field:Size(max = 500) val reason: String? = null,
    /** Accept an amount below what expenses already use (otherwise BUDGET_BELOW_USAGE). */
    val allowBelowUsage: Boolean = false,
)

data class BudgetRequest(
    @field:NotBlank @field:Size(max = 120) val name: String?,
    @field:NotNull val categoryId: UUID?,
    @field:NotBlank @field:Size(min = 3, max = 3) val currency: String?,
    @field:NotNull @field:Digits(integer = 16, fraction = 4) val amount: BigDecimal?,
    @field:NotNull val periodStart: LocalDate?,
    @field:NotNull val periodEnd: LocalDate?,
    val warningThresholdPct: Int? = null,
)


@RestController
@RequestMapping("/api/v1/organizations/{orgId}")
@Tag(name = "Business finance", description = "Suppliers, expense approval and budgets. No payment is ever executed.")
class BusinessFinanceController(
    private val suppliers: SupplierService,
    private val expenses: ExpenseService,
    private val budgets: BudgetService,
    private val idempotency: IdempotencyService,
) {
    // --- Suppliers ---------------------------------------------------------------------------

    @PostMapping("/suppliers")
    @ResponseStatus(HttpStatus.CREATED)
    fun createSupplier(@PathVariable orgId: UUID, @Valid @RequestBody b: SupplierRequest): SupplierView = suppliers.create(orgId, b.toInput())

    @GetMapping("/suppliers")
    fun listSuppliers(
        @PathVariable orgId: UUID,
        @RequestParam(required = false) q: String?,
        @RequestParam(defaultValue = "false") includeArchived: Boolean,
        @RequestParam(required = false) page: Int?,
        @RequestParam(required = false) size: Int?,
    ): PageResponse<SupplierView> = suppliers.list(orgId, q, includeArchived, PageRequest.of(page, size))

    @GetMapping("/suppliers/{id}")
    fun supplier(@PathVariable orgId: UUID, @PathVariable id: UUID): ResponseEntity<SupplierView> =
        suppliers.get(orgId, id).let { ResponseEntity.ok().eTag("\"${it.version}\"").body(it) }

    @Operation(summary = "Partial update; requires If-Match with the version. Send an empty string to clear an optional field.")
    @PatchMapping("/suppliers/{id}")
    fun updateSupplier(
        @PathVariable orgId: UUID, @PathVariable id: UUID, @RequestHeader("If-Match") ifMatch: String, @Valid @RequestBody b: SupplierRequest,
    ): ResponseEntity<SupplierView> = suppliers.update(orgId, id, ifMatchVersion(ifMatch), b.toInput()).let { ResponseEntity.ok().eTag("\"${it.version}\"").body(it) }

    @DeleteMapping("/suppliers/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun archiveSupplier(@PathVariable orgId: UUID, @PathVariable id: UUID) = suppliers.archive(orgId, id)

    // --- Expenses ----------------------------------------------------------------------------

    @Operation(summary = "Create a DRAFT expense. Supports Idempotency-Key.")
    @PostMapping("/expenses")
    fun createExpense(
        @PathVariable orgId: UUID,
        @Valid @RequestBody b: ExpenseRequest,
        @RequestHeader("Idempotency-Key", required = false) key: String?,
    ): ResponseEntity<String> {
        val op = { StoredResponse(201, Json.write(expenses.create(orgId, b.toInput()))) }
        val r = if (key != null) idempotency.execute("expense.create", CurrentPrincipal.get().subjectId, key, "$orgId|${Json.write(b)}", op) else op()
        val builder = ResponseEntity.status(r.status).contentType(MediaType.APPLICATION_JSON)
        if (r.replayed) builder.header("Idempotent-Replayed", "true")
        return builder.body(r.body)
    }

    @GetMapping("/expenses")
    fun listExpenses(
        @PathVariable orgId: UUID,
        @RequestParam(required = false) status: ExpenseStatus?,
        @RequestParam(required = false) supplierId: UUID?,
        @RequestParam(required = false) categoryId: UUID?,
        @RequestParam(required = false) from: LocalDate?,
        @RequestParam(required = false) to: LocalDate?,
        @RequestParam(defaultValue = "false") mine: Boolean,
        @RequestParam(required = false) page: Int?,
        @RequestParam(required = false) size: Int?,
    ): PageResponse<ExpenseView> = expenses.list(orgId, ExpenseFilter(status, supplierId, categoryId, from, to, mine), PageRequest.of(page, size))

    @GetMapping("/expenses/{id}")
    fun expense(@PathVariable orgId: UUID, @PathVariable id: UUID): ResponseEntity<ExpenseView> =
        expenses.get(orgId, id).let { ResponseEntity.ok().eTag("\"${it.version}\"").body(it) }

    @Operation(summary = "Edit a DRAFT expense (author only); requires If-Match with the version.")
    @PatchMapping("/expenses/{id}")
    fun updateExpense(
        @PathVariable orgId: UUID, @PathVariable id: UUID, @RequestHeader("If-Match") ifMatch: String, @Valid @RequestBody b: ExpenseRequest,
    ): ResponseEntity<ExpenseView> = expenses.update(orgId, id, ifMatchVersion(ifMatch), b.toInput()).let { ResponseEntity.ok().eTag("\"${it.version}\"").body(it) }

    @PostMapping("/expenses/{id}/submit")
    fun submit(@PathVariable orgId: UUID, @PathVariable id: UUID): ExpenseView = expenses.submit(orgId, id)

    @Operation(summary = "Approve (not by the author). If a budget would be exceeded, requires acknowledgeBudgetOverrun=true and a reason.")
    @PostMapping("/expenses/{id}/approve")
    fun approve(@PathVariable orgId: UUID, @PathVariable id: UUID, @Valid @RequestBody(required = false) b: ExpenseApproveRequest?): ExpenseView =
        expenses.approve(orgId, id, b?.acknowledgeBudgetOverrun ?: false, b?.reason)

    @PostMapping("/expenses/{id}/reject")
    fun reject(@PathVariable orgId: UUID, @PathVariable id: UUID, @Valid @RequestBody b: RejectRequest): ExpenseView = expenses.reject(orgId, id, b.reason)

    @PostMapping("/expenses/{id}/cancel")
    fun cancel(@PathVariable orgId: UUID, @PathVariable id: UUID): ExpenseView = expenses.cancel(orgId, id)

    @Operation(summary = "Record that the expense was paid outside the platform (no payment is executed).")
    @PostMapping("/expenses/{id}/payment")
    fun recordPayment(@PathVariable orgId: UUID, @PathVariable id: UUID, @Valid @RequestBody b: PaymentRequest): ExpenseView =
        expenses.recordPayment(orgId, id, PaymentRecord(b.paidOn!!, b.paymentReference, b.transactionId))

    // --- Budgets -----------------------------------------------------------------------------

    @PostMapping("/budgets")
    @ResponseStatus(HttpStatus.CREATED)
    fun createBudget(@PathVariable orgId: UUID, @Valid @RequestBody b: BudgetRequest): BudgetView =
        budgets.create(orgId, BudgetInput(b.name!!, b.categoryId!!, b.currency!!, b.amount!!, b.periodStart!!, b.periodEnd!!, b.warningThresholdPct))

    @GetMapping("/budgets")
    fun listBudgets(@PathVariable orgId: UUID, @RequestParam(required = false) activeOn: LocalDate?): List<BudgetView> = budgets.list(orgId, activeOn)

    @GetMapping("/budgets/{id}")
    fun budget(@PathVariable orgId: UUID, @PathVariable id: UUID): ResponseEntity<BudgetView> =
        budgets.get(orgId, id).let { ResponseEntity.ok().eTag("\"${it.version}\"").body(it) }

    @Operation(summary = "Revise a budget (name, amount, period, threshold); requires If-Match. Every revision is kept in its history.")
    @PatchMapping("/budgets/{id}")
    fun updateBudget(
        @PathVariable orgId: UUID, @PathVariable id: UUID, @RequestHeader("If-Match") ifMatch: String, @Valid @RequestBody b: UpdateBudgetRequest,
    ): ResponseEntity<BudgetView> = budgets.update(orgId, id, ifMatchVersion(ifMatch),
        BudgetChange(b.name, b.amount, b.periodStart, b.periodEnd, b.warningThresholdPct, b.reason, b.allowBelowUsage),
    ).let { ResponseEntity.ok().eTag("\"${it.version}\"").body(it) }

    @GetMapping("/budgets/{id}/history")
    fun budgetHistory(@PathVariable orgId: UUID, @PathVariable id: UUID): List<BudgetRevisionView> = budgets.history(orgId, id)


    @DeleteMapping("/budgets/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun archiveBudget(@PathVariable orgId: UUID, @PathVariable id: UUID) = budgets.archive(orgId, id)
}
