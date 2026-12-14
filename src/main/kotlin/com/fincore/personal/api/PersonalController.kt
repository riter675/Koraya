package com.fincore.personal.api

import com.fincore.personal.application.BalanceDeclarationView
import com.fincore.personal.application.BalanceOverview
import com.fincore.personal.application.BalanceService
import com.fincore.personal.application.CorrectionValues
import com.fincore.personal.application.DeclaredOperation
import com.fincore.personal.application.DeclaredPatch
import com.fincore.personal.application.DeclaredTransactionService
import com.fincore.personal.application.PersonalAnalytics
import com.fincore.personal.application.PersonalAnalyticsService
import com.fincore.personal.application.PersonalOverview
import com.fincore.personal.application.PersonalSpaceService
import com.fincore.personal.application.PersonalSpaceView
import com.fincore.personal.application.TransferInput
import com.fincore.personal.application.TransferService
import com.fincore.personal.application.TransferView
import com.fincore.shared.api.ifMatchVersion
import com.fincore.shared.idempotency.IdempotencyService
import com.fincore.shared.idempotency.StoredResponse
import com.fincore.shared.infrastructure.Json
import com.fincore.shared.security.CurrentPrincipal
import com.fincore.transactions.application.TransactionView
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.media.Content
import io.swagger.v3.oas.annotations.media.Schema
import io.swagger.v3.oas.annotations.responses.ApiResponse
import io.swagger.v3.oas.annotations.tags.Tag
import jakarta.validation.Valid
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Size
import org.springframework.format.annotation.DateTimeFormat
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PatchMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController
import java.time.LocalDate
import java.util.UUID

data class OpenPersonalSpaceRequest(@field:Size(min = 3, max = 3) val defaultCurrency: String? = null)

data class DeclaredOperationRequest(
    @field:NotNull val accountId: UUID?,
    @field:NotNull val bookingDate: LocalDate?,
    @field:NotNull val amountMinor: Long?,
    @field:NotBlank @field:Size(max = 500) val description: String?,
    val valueDate: LocalDate? = null,
    @field:Size(max = 60) val transactionType: String? = null,
    val categoryId: UUID? = null,
    @field:Size(max = 140) val reference: String? = null,
)

data class DeclaredPatchRequest(
    val bookingDate: LocalDate? = null,
    val amountMinor: Long? = null,
    @field:Size(min = 1, max = 500) val description: String? = null,
    val valueDate: LocalDate? = null,
    val clearValueDate: Boolean = false,
    @field:Size(max = 60) val transactionType: String? = null,
    @field:Size(max = 500) val reason: String? = null,
)

data class ExclusionRequest(@field:NotBlank @field:Size(min = 3, max = 500) val reason: String?)
data class InclusionRequest(@field:Size(max = 500) val reason: String? = null)

data class CorrectionRequest(
    @field:NotNull val bookingDate: LocalDate?,
    @field:NotNull val amountMinor: Long?,
    @field:NotBlank @field:Size(max = 500) val description: String?,
    val valueDate: LocalDate? = null,
    @field:Size(max = 60) val transactionType: String? = null,
    @field:NotBlank @field:Size(min = 3, max = 500) val reason: String?,
)

data class TransferRequest(
    @field:NotNull val fromAccountId: UUID?,
    @field:NotNull val toAccountId: UUID?,
    @field:NotNull val amountMinor: Long?,
    @field:NotNull val bookingDate: LocalDate?,
    val receivedAmountMinor: Long? = null,
    @field:Size(max = 500) val description: String? = null,
)

data class CancellationRequest(@field:NotBlank @field:Size(min = 3, max = 500) val reason: String?)

/** The corrected transfer, plus why the old one is cancelled (default « Corrigé »). */
data class TransferReplacementRequest(
    @field:NotNull val fromAccountId: UUID?,
    @field:NotNull val toAccountId: UUID?,
    @field:NotNull val amountMinor: Long?,
    @field:NotNull val bookingDate: LocalDate?,
    val receivedAmountMinor: Long? = null,
    @field:Size(max = 500) val description: String? = null,
    @field:Size(min = 3, max = 500) val reason: String? = null,
)

data class TransferLinkRequest(@field:NotNull val outgoingTransactionId: UUID?, @field:NotNull val incomingTransactionId: UUID?)

data class BalanceDeclarationRequest(
    @field:NotNull val balanceMinor: Long?,
    @field:NotNull val asOfDate: LocalDate?,
    @field:Size(max = 200) val note: String? = null,
)

@RestController
@RequestMapping("/api/v1")
@Tag(name = "Personal space", description = "KORAYA Personnel: one person's own accounts, declared operations, transfers and balances (ADR-0024, ADR-0025).")
class PersonalController(
    private val spaces: PersonalSpaceService,
    private val declared: DeclaredTransactionService,
    private val transfers: TransferService,
    private val balances: BalanceService,
    private val analytics: PersonalAnalyticsService,
    private val idempotency: IdempotencyService,
) {
    // --- The space ---------------------------------------------------------------------------

    @Operation(summary = "Open the personal space of the signed-in person. Idempotent: 201 the first time, 200 with the same space afterwards.")
    @PostMapping("/me/personal-space")
    fun open(@Valid @RequestBody(required = false) b: OpenPersonalSpaceRequest?): ResponseEntity<PersonalSpaceView> {
        val space = spaces.open(b?.defaultCurrency)
        return ResponseEntity.status(if (space.created) HttpStatus.CREATED else HttpStatus.OK).body(space)
    }

    @Operation(summary = "The personal space of the signed-in person; 404 PERSONAL_SPACE_NOT_FOUND before it is opened.")
    @GetMapping("/me/personal-space")
    fun space(): PersonalSpaceView = spaces.get()

    // --- Declared operations -----------------------------------------------------------------

    @Operation(summary = "Declare an operation (cash, or anything no statement shows). Supports Idempotency-Key.")
    @ApiResponse(responseCode = "201", content = [Content(mediaType = "application/json", schema = Schema(implementation = TransactionView::class))])
    @PostMapping("/organizations/{orgId}/transactions/declared")
    fun record(
        @PathVariable orgId: UUID,
        @Valid @RequestBody b: DeclaredOperationRequest,
        @RequestHeader("Idempotency-Key", required = false) key: String?,
    ): ResponseEntity<String> {
        val op = {
            StoredResponse(201, Json.write(declared.record(orgId, DeclaredOperation(b.accountId!!, b.bookingDate!!, b.amountMinor!!, b.description!!,
                b.valueDate, b.transactionType, b.categoryId, b.reference))))
        }
        return replayable(if (key != null) idempotency.execute("transaction.declare", CurrentPrincipal.get().subjectId, key, "$orgId|${Json.write(b)}", op) else op())
    }

    @Operation(summary = "Edit a declared operation; requires If-Match with its version. Every changed field is kept in its history.")
    @PatchMapping("/organizations/{orgId}/transactions/{id}/declared")
    fun edit(
        @PathVariable orgId: UUID, @PathVariable id: UUID, @RequestHeader("If-Match") ifMatch: String, @Valid @RequestBody b: DeclaredPatchRequest,
    ): ResponseEntity<TransactionView> = declared.edit(orgId, id, ifMatchVersion(ifMatch),
        DeclaredPatch(b.bookingDate, b.amountMinor, b.description, b.valueDate, b.clearValueDate, b.transactionType), b.reason).tagged()

    @Operation(summary = "Exclude an operation, imported or declared, from every total. Nothing is deleted; requires If-Match.")
    @PutMapping("/organizations/{orgId}/transactions/{id}/exclusion")
    fun exclude(
        @PathVariable orgId: UUID, @PathVariable id: UUID, @RequestHeader("If-Match") ifMatch: String, @Valid @RequestBody b: ExclusionRequest,
    ): ResponseEntity<TransactionView> = declared.exclude(orgId, id, ifMatchVersion(ifMatch), b.reason!!).tagged()

    @Operation(summary = "Count an excluded operation again; requires If-Match. Refused when the same money would count twice.")
    @DeleteMapping("/organizations/{orgId}/transactions/{id}/exclusion")
    fun include(
        @PathVariable orgId: UUID, @PathVariable id: UUID, @RequestHeader("If-Match") ifMatch: String,
        @Valid @RequestBody(required = false) b: InclusionRequest?,
    ): ResponseEntity<TransactionView> = declared.include(orgId, id, ifMatchVersion(ifMatch), b?.reason).tagged()

    @Operation(summary = "Correct an imported operation: it is excluded untouched and a declared operation replaces it. Requires If-Match.")
    @PostMapping("/organizations/{orgId}/transactions/{id}/corrections")
    @ResponseStatus(HttpStatus.CREATED)
    fun correct(
        @PathVariable orgId: UUID, @PathVariable id: UUID, @RequestHeader("If-Match") ifMatch: String, @Valid @RequestBody b: CorrectionRequest,
    ): TransactionView = declared.correct(orgId, id, ifMatchVersion(ifMatch),
        CorrectionValues(b.bookingDate!!, b.amountMinor!!, b.description!!, b.valueDate, b.transactionType), b.reason!!)

    @Operation(summary = "Cancel a declared operation for good: kept with its history, excluded from every total, never editable again. Requires If-Match.")
    @PostMapping("/organizations/{orgId}/transactions/{id}/cancellation")
    fun cancel(
        @PathVariable orgId: UUID, @PathVariable id: UUID, @RequestHeader("If-Match") ifMatch: String, @Valid @RequestBody b: CancellationRequest,
    ): ResponseEntity<TransactionView> = declared.cancel(orgId, id, ifMatchVersion(ifMatch), b.reason!!).tagged()

    // --- Transfers ---------------------------------------------------------------------------

    @Operation(summary = "Record a transfer between two of your accounts (two declared legs). Supports Idempotency-Key.")
    @ApiResponse(responseCode = "201", content = [Content(mediaType = "application/json", schema = Schema(implementation = TransferView::class))])
    @PostMapping("/organizations/{orgId}/transfers")
    fun createTransfer(
        @PathVariable orgId: UUID,
        @Valid @RequestBody b: TransferRequest,
        @RequestHeader("Idempotency-Key", required = false) key: String?,
    ): ResponseEntity<String> {
        val op = {
            StoredResponse(201, Json.write(transfers.create(orgId, TransferInput(b.fromAccountId!!, b.toAccountId!!, b.amountMinor!!, b.bookingDate!!,
                b.receivedAmountMinor, b.description))))
        }
        return replayable(if (key != null) idempotency.execute("transfer.create", CurrentPrincipal.get().subjectId, key, "$orgId|${Json.write(b)}", op) else op())
    }

    @Operation(summary = "Link two existing operations (a debit and a credit on two accounts) as one transfer.")
    @PostMapping("/organizations/{orgId}/transfers/links")
    @ResponseStatus(HttpStatus.CREATED)
    fun linkTransfer(@PathVariable orgId: UUID, @Valid @RequestBody b: TransferLinkRequest): TransferView =
        transfers.linkExisting(orgId, b.outgoingTransactionId!!, b.incomingTransactionId!!)

    @GetMapping("/organizations/{orgId}/transfers")
    fun listTransfers(@PathVariable orgId: UUID, @RequestParam(required = false) limit: Int?): List<TransferView> = transfers.list(orgId, limit ?: 200)

    @GetMapping("/organizations/{orgId}/transfers/{id}")
    fun transfer(@PathVariable orgId: UUID, @PathVariable id: UUID): TransferView = transfers.get(orgId, id)

    @Operation(summary = "Cancel a transfer of declared operations: the transfer and both legs are kept, excluded from every total, atomically.")
    @PostMapping("/organizations/{orgId}/transfers/{id}/cancellation")
    fun cancelTransfer(@PathVariable orgId: UUID, @PathVariable id: UUID, @Valid @RequestBody b: CancellationRequest): TransferView =
        transfers.cancel(orgId, id, b.reason!!)

    @Operation(summary = "Correct a transfer: the old one is cancelled and the corrected one recorded in one step. Supports Idempotency-Key.")
    @ApiResponse(responseCode = "201", content = [Content(mediaType = "application/json", schema = Schema(implementation = TransferView::class))])
    @PostMapping("/organizations/{orgId}/transfers/{id}/replacement")
    fun replaceTransfer(
        @PathVariable orgId: UUID, @PathVariable id: UUID,
        @Valid @RequestBody b: TransferReplacementRequest,
        @RequestHeader("Idempotency-Key", required = false) key: String?,
    ): ResponseEntity<String> {
        val op = {
            StoredResponse(201, Json.write(transfers.replace(orgId, id, TransferInput(b.fromAccountId!!, b.toAccountId!!, b.amountMinor!!, b.bookingDate!!,
                b.receivedAmountMinor, b.description), b.reason)))
        }
        return replayable(if (key != null) idempotency.execute("transfer.replace", CurrentPrincipal.get().subjectId, key, "$orgId|$id|${Json.write(b)}", op) else op())
    }

    @Operation(summary = "Unlink a transfer. Both operations stay and count again as income and expense. A cancelled transfer is kept (409).")
    @DeleteMapping("/organizations/{orgId}/transfers/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun unlinkTransfer(@PathVariable orgId: UUID, @PathVariable id: UUID) = transfers.unlink(orgId, id)

    // --- Balances ----------------------------------------------------------------------------

    @Operation(summary = "Declare what an account held at the end of a day. Supports Idempotency-Key.")
    @ApiResponse(responseCode = "201", content = [Content(mediaType = "application/json", schema = Schema(implementation = BalanceDeclarationView::class))])
    @PostMapping("/organizations/{orgId}/accounts/{accountId}/balance-declarations")
    fun declareBalance(
        @PathVariable orgId: UUID, @PathVariable accountId: UUID, @Valid @RequestBody b: BalanceDeclarationRequest,
        @RequestHeader("Idempotency-Key", required = false) key: String?,
    ): ResponseEntity<String> {
        val op = { StoredResponse(201, Json.write(balances.declare(orgId, accountId, b.balanceMinor!!, b.asOfDate!!, b.note))) }
        return replayable(if (key != null) idempotency.execute("balance.declare", CurrentPrincipal.get().subjectId, key, "$orgId|$accountId|${Json.write(b)}", op) else op())
    }

    @GetMapping("/organizations/{orgId}/balance-declarations")
    fun declarations(@PathVariable orgId: UUID, @RequestParam(required = false) accountId: UUID?): List<BalanceDeclarationView> =
        balances.declarations(orgId, accountId)

    @Operation(summary = "Withdraw a wrong declaration. It stays in the history, flagged.")
    @PostMapping("/organizations/{orgId}/balance-declarations/{id}/withdrawal")
    fun withdrawDeclaration(@PathVariable orgId: UUID, @PathVariable id: UUID): BalanceDeclarationView = balances.withdraw(orgId, id)

    @Operation(summary = "Declared and estimated balance of every active account, with totals per currency.")
    @GetMapping("/organizations/{orgId}/balances")
    fun balances(@PathVariable orgId: UUID): BalanceOverview = balances.balances(orgId)

    @Operation(summary = "Income, expenses and transfers of a period (default: current month), per currency.")
    @GetMapping("/organizations/{orgId}/personal-overview")
    fun overview(
        @PathVariable orgId: UUID,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) from: LocalDate?,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) to: LocalDate?,
    ): PersonalOverview = balances.overview(orgId, from, to)

    @Operation(summary = "Breakdowns of a period (default: current month) per currency: by category, account, account and category, day and month. Same rules as the overview, so each adds up to it.")
    @GetMapping("/organizations/{orgId}/personal-analytics")
    fun analytics(
        @PathVariable orgId: UUID,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) from: LocalDate?,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) to: LocalDate?,
    ): PersonalAnalytics = analytics.analytics(orgId, from, to)

    private fun replayable(r: StoredResponse): ResponseEntity<String> {
        val builder = ResponseEntity.status(r.status).contentType(MediaType.APPLICATION_JSON)
        if (r.replayed) builder.header("Idempotent-Replayed", "true")
        return builder.body(r.body)
    }

    private fun TransactionView.tagged() = ResponseEntity.ok().eTag("\"$version\"").body(this)
}
