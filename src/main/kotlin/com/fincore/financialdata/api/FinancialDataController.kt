package com.fincore.financialdata.api

import com.fincore.financialdata.application.AccountView
import com.fincore.financialdata.application.SourceAccountService
import com.fincore.financialdata.application.SourceType
import com.fincore.financialdata.application.SourceView
import io.swagger.v3.oas.annotations.tags.Tag
import jakarta.validation.Valid
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Size
import org.springframework.http.HttpStatus
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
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

@RestController
@RequestMapping("/api/v1/organizations/{orgId}")
@Tag(name = "Financial data")
class FinancialDataController(private val service: SourceAccountService) {
    @PostMapping("/sources")
    @ResponseStatus(HttpStatus.CREATED)
    fun createSource(@PathVariable orgId: UUID, @Valid @RequestBody b: CreateSourceRequest): SourceView = service.createSource(orgId, b.name, b.type!!)

    @GetMapping("/sources")
    fun sources(@PathVariable orgId: UUID): List<SourceView> = service.listSources(orgId)

    @PostMapping("/accounts")
    @ResponseStatus(HttpStatus.CREATED)
    fun createAccount(@PathVariable orgId: UUID, @Valid @RequestBody b: CreateAccountRequest): AccountView =
        service.createAccount(orgId, b.sourceId!!, b.name, b.currency, b.identifier)

    @GetMapping("/accounts")
    fun accounts(@PathVariable orgId: UUID): List<AccountView> = service.listAccounts(orgId)
}
