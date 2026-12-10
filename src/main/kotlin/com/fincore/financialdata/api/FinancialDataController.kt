package com.fincore.financialdata.api

import com.fincore.financialdata.application.AccountView
import com.fincore.financialdata.application.SourceAccountService
import com.fincore.financialdata.application.SourceType
import com.fincore.financialdata.application.SourceView
import com.fincore.shared.api.ifMatchVersion
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.tags.Tag
import jakarta.validation.Valid
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Size
import org.springframework.http.HttpStatus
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
import java.util.UUID

data class CreateSourceRequest(@field:NotBlank @field:Size(max = 120) val name: String, @field:NotNull val type: SourceType?)
data class CreateAccountRequest(
    @field:NotNull val sourceId: UUID?,
    @field:NotBlank @field:Size(max = 120) val name: String,
    @field:NotBlank @field:Size(min = 3, max = 3) val currency: String,
    @field:Size(max = 64) val identifier: String? = null,
)
/** The type of a source is not editable: it decides how reconciliation reads the source. */
data class UpdateSourceRequest(@field:NotBlank @field:Size(max = 120) val name: String)
/** Currency and source are not editable. identifier: absent keeps it, "" clears it. */
data class UpdateAccountRequest(@field:Size(min = 1, max = 120) val name: String? = null, @field:Size(max = 64) val identifier: String? = null)

@RestController
@RequestMapping("/api/v1/organizations/{orgId}")
@Tag(name = "Financial data")
class FinancialDataController(private val service: SourceAccountService) {
    @PostMapping("/sources")
    @ResponseStatus(HttpStatus.CREATED)
    fun createSource(@PathVariable orgId: UUID, @Valid @RequestBody b: CreateSourceRequest): SourceView = service.createSource(orgId, b.name, b.type!!)

    @GetMapping("/sources")
    fun sources(@PathVariable orgId: UUID, @RequestParam(defaultValue = "false") includeArchived: Boolean): List<SourceView> =
        service.listSources(orgId, includeArchived)

    @GetMapping("/sources/{id}")
    fun source(@PathVariable orgId: UUID, @PathVariable id: UUID): ResponseEntity<SourceView> = etag(service.getSource(orgId, id))

    @Operation(summary = "Rename a source; requires If-Match with the version.")
    @PatchMapping("/sources/{id}")
    fun updateSource(
        @PathVariable orgId: UUID, @PathVariable id: UUID, @RequestHeader("If-Match") ifMatch: String, @Valid @RequestBody b: UpdateSourceRequest,
    ): ResponseEntity<SourceView> = etag(service.renameSource(orgId, id, ifMatchVersion(ifMatch), b.name))

    @Operation(summary = "Archive a source (refused while it has active accounts: SOURCE_HAS_ACCOUNTS). Imported data is kept.")
    @DeleteMapping("/sources/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun archiveSource(@PathVariable orgId: UUID, @PathVariable id: UUID) = service.archiveSource(orgId, id)

    @PostMapping("/sources/{id}/restore")
    fun restoreSource(@PathVariable orgId: UUID, @PathVariable id: UUID): ResponseEntity<SourceView> = etag(service.restoreSource(orgId, id))

    @PostMapping("/accounts")
    @ResponseStatus(HttpStatus.CREATED)
    fun createAccount(@PathVariable orgId: UUID, @Valid @RequestBody b: CreateAccountRequest): AccountView =
        service.createAccount(orgId, b.sourceId!!, b.name, b.currency, b.identifier)

    @GetMapping("/accounts")
    fun accounts(@PathVariable orgId: UUID, @RequestParam(defaultValue = "false") includeArchived: Boolean): List<AccountView> =
        service.listAccounts(orgId, includeArchived)

    @GetMapping("/accounts/{id}")
    fun account(@PathVariable orgId: UUID, @PathVariable id: UUID): ResponseEntity<AccountView> = etag(service.getAccount(orgId, id))

    @Operation(summary = "Rename an account or change its displayed identifier; requires If-Match with the version.")
    @PatchMapping("/accounts/{id}")
    fun updateAccount(
        @PathVariable orgId: UUID, @PathVariable id: UUID, @RequestHeader("If-Match") ifMatch: String, @Valid @RequestBody b: UpdateAccountRequest,
    ): ResponseEntity<AccountView> = etag(service.updateAccount(orgId, id, ifMatchVersion(ifMatch), b.name, b.identifier))

    @Operation(summary = "Archive an account: its transactions stay, new imports are refused (ACCOUNT_BUSY while an import runs).")
    @DeleteMapping("/accounts/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun archiveAccount(@PathVariable orgId: UUID, @PathVariable id: UUID) = service.archiveAccount(orgId, id)

    @PostMapping("/accounts/{id}/restore")
    fun restoreAccount(@PathVariable orgId: UUID, @PathVariable id: UUID): ResponseEntity<AccountView> = etag(service.restoreAccount(orgId, id))

    private fun etag(v: SourceView) = ResponseEntity.ok().eTag("\"${v.version}\"").body(v)
    private fun etag(v: AccountView) = ResponseEntity.ok().eTag("\"${v.version}\"").body(v)
}
