package com.fincore.imports.api

import com.fincore.imports.application.SuggestedMapping
import com.fincore.imports.application.ImportCommand
import com.fincore.imports.application.ImportErrorView
import com.fincore.imports.application.ImportJobView
import com.fincore.imports.application.ImportService
import com.fincore.imports.domain.ColumnMapping
import com.fincore.shared.paging.PageRequest
import com.fincore.shared.paging.PageResponse
import com.fincore.shared.domain.ValidationException
import com.fincore.shared.infrastructure.Json
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.tags.Tag
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RequestPart
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.multipart.MultipartFile
import tools.jackson.module.kotlin.readValue
import java.util.UUID

@RestController
@RequestMapping("/api/v1/organizations/{orgId}/imports")
@Tag(name = "Imports")
class ImportController(private val imports: ImportService) {

    @PostMapping(consumes = [MediaType.MULTIPART_FORM_DATA_VALUE])
    @Operation(summary = "Upload a CSV/XLSX statement. Processing is asynchronous (202). Idempotency-Key is recommended.")
    fun create(
        @PathVariable orgId: UUID,
        @RequestPart("file") file: MultipartFile,
        @RequestParam accountId: UUID,
        @RequestParam(required = false) mapping: String?,
        @RequestParam(defaultValue = "false") allowPartial: Boolean,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
    ): ResponseEntity<String> {
        val parsedMapping = if (mapping.isNullOrBlank()) ColumnMapping() else try {
            Json.mapper.readValue<ColumnMapping>(mapping)
        } catch (e: Exception) {
            throw ValidationException("mapping must be a valid JSON column mapping", code = "INVALID_MAPPING")
        }
        val result = imports.create(ImportCommand(orgId, accountId, file.originalFilename, file.bytes, parsedMapping, allowPartial, idempotencyKey))
        val builder = ResponseEntity.status(result.status).contentType(MediaType.APPLICATION_JSON)
        if (result.replayed) builder.header("Idempotent-Replayed", "true")
        return builder.body(result.body)
    }

    @GetMapping
    fun list(@PathVariable orgId: UUID, @RequestParam accountId: UUID?, @RequestParam status: String?,
             @RequestParam page: Int?, @RequestParam size: Int?): PageResponse<ImportJobView> =
        imports.list(orgId, accountId, status, PageRequest.of(page, size))

    @GetMapping("/suggested-mapping")
    @Operation(summary = "Column mapping of the last successful import into an account, to reuse for the next statement")
    fun suggestedMapping(@PathVariable orgId: UUID, @RequestParam accountId: UUID): SuggestedMapping = imports.suggestedMapping(orgId, accountId)

    @GetMapping("/{id}")
    fun get(@PathVariable orgId: UUID, @PathVariable id: UUID): ImportJobView = imports.get(orgId, id)

    @GetMapping("/{id}/errors")
    fun errors(@PathVariable orgId: UUID, @PathVariable id: UUID, @RequestParam page: Int?, @RequestParam size: Int?): PageResponse<ImportErrorView> =
        imports.errors(orgId, id, PageRequest.of(page, size))

    @PostMapping("/{id}/retry")
    fun retry(@PathVariable orgId: UUID, @PathVariable id: UUID): ImportJobView = imports.retry(orgId, id)
}
