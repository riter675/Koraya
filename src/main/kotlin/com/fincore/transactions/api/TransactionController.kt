package com.fincore.transactions.api

import com.fincore.shared.paging.PageRequest
import com.fincore.shared.paging.PageResponse
import com.fincore.transactions.application.CategoryView
import com.fincore.shared.api.ifMatchVersion
import com.fincore.transactions.application.CategoryArchiveResult
import com.fincore.transactions.application.CommentView
import com.fincore.transactions.application.Direction
import com.fincore.transactions.application.FlowSummary
import com.fincore.transactions.application.ReconciliationFilter
import com.fincore.transactions.application.TransactionDetail
import com.fincore.transactions.application.TransactionFilter
import com.fincore.transactions.application.TransactionService
import com.fincore.transactions.application.TransactionView
import io.swagger.v3.oas.annotations.tags.Tag
import io.swagger.v3.oas.annotations.Operation
import jakarta.servlet.http.HttpServletResponse
import jakarta.validation.Valid
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Size
import io.swagger.v3.oas.annotations.Parameter
import org.springframework.format.annotation.DateTimeFormat
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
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
import java.time.LocalDate
import java.util.UUID

data class CategorizeRequest(val categoryId: UUID?, @field:Size(max = 500) val reason: String? = null, val version: Long? = null)
data class ReferenceRequest(@field:Size(max = 140) val internalReference: String?, @field:Size(max = 500) val reason: String? = null, val version: Long? = null)
data class CommentRequest(@field:NotBlank @field:Size(max = 2000) val body: String)
data class CategoryRequest(@field:NotBlank @field:Size(max = 80) val name: String, @field:NotBlank val kind: String = "ANY")
data class UpdateCategoryRequest(@field:Size(min = 1, max = 80) val name: String? = null, val kind: String? = null)
/** reassignTo: move the category's transactions to this active category (each move is recorded); absent: they keep it. */
data class ArchiveCategoryRequest(val reassignTo: UUID? = null, @field:Size(max = 500) val reason: String? = null)

@RestController
@RequestMapping("/api/v1/organizations/{orgId}")
@Tag(name = "Transactions")
class TransactionController(private val service: TransactionService) {

    @Suppress("LongParameterList")
    private fun filter(from: LocalDate?, to: LocalDate?, minAmount: Long?, maxAmount: Long?, currency: String?, accountId: UUID?,
                       sourceId: UUID?, categoryId: UUID?, uncategorized: Boolean, type: String?, direction: Direction?, reference: String?,
                       q: String?, importJobId: UUID?, reconciliation: ReconciliationFilter?, excluded: Boolean? = null,
                       cancelled: Boolean? = null) =
        TransactionFilter(from, to, minAmount, maxAmount, currency?.uppercase(), accountId, sourceId, categoryId, uncategorized, type,
            direction, reference, q, importJobId, reconciliation, excluded, cancelled)

    @GetMapping("/transactions")
    fun list(
        @PathVariable orgId: UUID,
        @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) from: LocalDate?,
        @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) to: LocalDate?,
        @RequestParam minAmount: Long?, @RequestParam maxAmount: Long?, @RequestParam currency: String?,
        @RequestParam accountId: UUID?, @RequestParam sourceId: UUID?, @RequestParam categoryId: UUID?,
        @RequestParam(defaultValue = "false") uncategorized: Boolean, @RequestParam type: String?, @RequestParam direction: Direction?,
        @RequestParam reference: String?, @RequestParam q: String?, @RequestParam importJobId: UUID?,
        @RequestParam reconciliation: ReconciliationFilter?,
        @Parameter(description = "Absent: every row. false: rows that count in totals. true: excluded rows only.") @RequestParam excluded: Boolean?,
        @Parameter(description = "Absent: every row. true: cancelled declared operations only. false: every other row.") @RequestParam cancelled: Boolean?,
        @RequestParam page: Int?, @RequestParam size: Int?,
    ): PageResponse<TransactionView> = service.list(orgId,
        filter(from, to, minAmount, maxAmount, currency, accountId, sourceId, categoryId, uncategorized, type, direction, reference, q, importJobId, reconciliation, excluded, cancelled),
        PageRequest.of(page, size))

    @GetMapping("/transactions/summary")
    fun summary(
        @PathVariable orgId: UUID,
        @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) from: LocalDate?,
        @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) to: LocalDate?,
        @RequestParam accountId: UUID?, @RequestParam sourceId: UUID?, @RequestParam categoryId: UUID?, @RequestParam currency: String?,
    ): FlowSummary = service.summary(orgId, filter(from, to, null, null, currency, accountId, sourceId, categoryId, false, null, null, null, null, null, null))

    @GetMapping("/transactions/export", produces = ["text/csv"])
    fun export(
        @PathVariable orgId: UUID,
        @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) from: LocalDate?,
        @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) to: LocalDate?,
        @RequestParam accountId: UUID?, @RequestParam categoryId: UUID?, @RequestParam currency: String?,
        @RequestParam reconciliation: ReconciliationFilter?, response: HttpServletResponse,
    ) {
        val f = filter(from, to, null, null, currency, accountId, null, categoryId, false, null, null, null, null, null, reconciliation)
        service.export(orgId, f) {
            response.contentType = "text/csv;charset=UTF-8"
            response.setHeader("Content-Disposition", "attachment; filename=\"transactions.csv\"")
            response.setHeader("Cache-Control", "no-store")
            response.writer
        }
    }

    @GetMapping("/transactions/{id}")
    fun detail(@PathVariable orgId: UUID, @PathVariable id: UUID): TransactionDetail = service.detail(orgId, id)

    @PatchMapping("/transactions/{id}/category")
    fun categorize(@PathVariable orgId: UUID, @PathVariable id: UUID, @Valid @RequestBody b: CategorizeRequest): TransactionView =
        service.categorize(orgId, id, b.categoryId, b.reason, b.version)

    @PatchMapping("/transactions/{id}/reference")
    fun reference(@PathVariable orgId: UUID, @PathVariable id: UUID, @Valid @RequestBody b: ReferenceRequest): TransactionView =
        service.setInternalReference(orgId, id, b.internalReference, b.reason, b.version)

    @PostMapping("/transactions/{id}/comments")
    @ResponseStatus(HttpStatus.CREATED)
    fun comment(@PathVariable orgId: UUID, @PathVariable id: UUID, @Valid @RequestBody b: CommentRequest): CommentView = service.addComment(orgId, id, b.body)

    @PostMapping("/categories")
    @ResponseStatus(HttpStatus.CREATED)
    fun createCategory(@PathVariable orgId: UUID, @Valid @RequestBody b: CategoryRequest): CategoryView = service.createCategory(orgId, b.name, b.kind)

    @GetMapping("/categories")
    fun categories(@PathVariable orgId: UUID, @RequestParam(defaultValue = "false") includeArchived: Boolean): List<CategoryView> =
        service.categories(orgId, includeArchived)

    @GetMapping("/categories/{id}")
    fun category(@PathVariable orgId: UUID, @PathVariable id: UUID): ResponseEntity<CategoryView> =
        service.category(orgId, id).let { ResponseEntity.ok().eTag("\"${it.version}\"").body(it) }

    @Operation(summary = "Rename a category or change its kind; requires If-Match with the version.")
    @PatchMapping("/categories/{id}")
    fun updateCategory(
        @PathVariable orgId: UUID, @PathVariable id: UUID, @RequestHeader("If-Match") ifMatch: String, @Valid @RequestBody b: UpdateCategoryRequest,
    ): ResponseEntity<CategoryView> = service.updateCategory(orgId, id, ifMatchVersion(ifMatch), b.name, b.kind)
        .let { ResponseEntity.ok().eTag("\"${it.version}\"").body(it) }

    @Operation(summary = "Archive a category, optionally moving its transactions to another one. Refused while open expenses or active budgets use it (CATEGORY_IN_USE).")
    @PostMapping("/categories/{id}/archive")
    fun archiveCategory(@PathVariable orgId: UUID, @PathVariable id: UUID, @Valid @RequestBody(required = false) b: ArchiveCategoryRequest?): CategoryArchiveResult =
        service.archiveCategory(orgId, id, b?.reassignTo, b?.reason)

    @PostMapping("/categories/{id}/restore")
    fun restoreCategory(@PathVariable orgId: UUID, @PathVariable id: UUID): ResponseEntity<CategoryView> =
        service.restoreCategory(orgId, id).let { ResponseEntity.ok().eTag("\"${it.version}\"").body(it) }
}
