package com.fincore.reconciliation.api

import com.fincore.reconciliation.application.ExceptionView
import com.fincore.reconciliation.application.MatchView
import com.fincore.reconciliation.application.ReconciliationService
import com.fincore.reconciliation.application.RunView
import com.fincore.shared.paging.PageRequest
import com.fincore.shared.paging.PageResponse
import com.fincore.shared.idempotency.IdempotencyService
import com.fincore.shared.idempotency.StoredResponse
import com.fincore.shared.infrastructure.Json
import com.fincore.shared.security.CurrentPrincipal
import io.swagger.v3.oas.annotations.tags.Tag
import jakarta.validation.Valid
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Size
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.time.LocalDate
import java.util.UUID

data class ManualMatchRequest(
    @field:NotNull val statementTransactionId: UUID?,
    @field:NotNull val bookTransactionId: UUID?,
    @field:Size(max = 500) val note: String? = null,
)

data class AutomaticRunRequest(
    @field:NotNull val statementAccountId: UUID?,
    @field:NotNull val bookAccountId: UUID?,
    @field:NotNull val from: LocalDate?,
    @field:NotNull val to: LocalDate?,
)

data class ApproveRequest(val version: Long? = null)
data class ReasonRequest(@field:NotBlank @field:Size(max = 500) val reason: String)
data class OptionalReasonRequest(@field:Size(max = 500) val reason: String? = null)
data class ResolveRequest(@field:NotBlank @field:Size(max = 500) val note: String)

@RestController
@RequestMapping("/api/v1/organizations/{orgId}/reconciliation")
@Tag(name = "Reconciliation")
class ReconciliationController(private val service: ReconciliationService, private val idempotency: IdempotencyService) {

    @PostMapping("/matches")
    fun manual(
        @PathVariable orgId: UUID,
        @Valid @RequestBody b: ManualMatchRequest,
        @RequestHeader("Idempotency-Key", required = false) key: String?,
    ): ResponseEntity<String> {
        val op = { StoredResponse(201, Json.write(service.createManualMatch(orgId, b.statementTransactionId!!, b.bookTransactionId!!, b.note))) }
        val r = if (key != null) {
            idempotency.execute("reconciliation.match", CurrentPrincipal.get().subjectId, key, "$orgId|${b.statementTransactionId}|${b.bookTransactionId}|${b.note}", op)
        } else {
            op()
        }
        val builder = ResponseEntity.status(r.status).contentType(MediaType.APPLICATION_JSON)
        if (r.replayed) builder.header("Idempotent-Replayed", "true")
        return builder.body(r.body)
    }

    @GetMapping("/matches")
    fun matches(
        @PathVariable orgId: UUID, @RequestParam status: String?, @RequestParam level: String?, @RequestParam transactionId: UUID?,
        @RequestParam page: Int?, @RequestParam size: Int?,
    ): PageResponse<MatchView> = service.listMatches(orgId, status, level, transactionId, PageRequest.of(page, size))

    @GetMapping("/matches/{id}")
    fun match(@PathVariable orgId: UUID, @PathVariable id: UUID): MatchView = service.getMatch(orgId, id)

    @PostMapping("/automatic")
    fun automatic(@PathVariable orgId: UUID, @Valid @RequestBody b: AutomaticRunRequest): RunView =
        service.runAutomatic(orgId, b.statementAccountId!!, b.bookAccountId!!, b.from!!, b.to!!)

    @GetMapping("/runs/{id}")
    fun run(@PathVariable orgId: UUID, @PathVariable id: UUID): RunView = service.getRun(orgId, id)

    @PostMapping("/matches/{id}/approve")
    fun approve(@PathVariable orgId: UUID, @PathVariable id: UUID, @RequestBody(required = false) b: ApproveRequest?): MatchView =
        service.approve(orgId, id, b?.version)

    @PostMapping("/matches/{id}/reject")
    fun reject(@PathVariable orgId: UUID, @PathVariable id: UUID, @Valid @RequestBody(required = false) b: OptionalReasonRequest?): MatchView =
        service.reject(orgId, id, b?.reason)

    @PostMapping("/matches/{id}/reverse")
    fun reverse(@PathVariable orgId: UUID, @PathVariable id: UUID, @Valid @RequestBody b: ReasonRequest): MatchView =
        service.reverse(orgId, id, b.reason)

    @GetMapping("/exceptions")
    fun exceptions(
        @PathVariable orgId: UUID, @RequestParam status: String?, @RequestParam type: String?,
        @RequestParam page: Int?, @RequestParam size: Int?,
    ): PageResponse<ExceptionView> = service.listExceptions(orgId, status, type, PageRequest.of(page, size))

    @PostMapping("/exceptions/{id}/resolve")
    fun resolve(@PathVariable orgId: UUID, @PathVariable id: UUID, @Valid @RequestBody b: ResolveRequest): ExceptionView =
        service.resolveException(orgId, id, b.note)
}
