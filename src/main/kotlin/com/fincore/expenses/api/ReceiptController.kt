package com.fincore.expenses.api

import com.fincore.expenses.application.ReceiptService
import com.fincore.expenses.application.ReceiptView
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.tags.Tag
import org.springframework.http.CacheControl
import org.springframework.http.ContentDisposition
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestPart
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.multipart.MultipartFile
import java.util.UUID

@RestController
@RequestMapping("/api/v1/organizations/{orgId}/expenses/{expenseId}/receipts")
@Tag(name = "Business finance")
class ReceiptController(private val receipts: ReceiptService) {

    @Operation(summary = "Attach a receipt (JPEG, PNG or PDF, 10 MB max) to a DRAFT expense. Author only.")
    @PostMapping(consumes = [MediaType.MULTIPART_FORM_DATA_VALUE])
    @ResponseStatus(HttpStatus.CREATED)
    fun addReceipt(@PathVariable orgId: UUID, @PathVariable expenseId: UUID, @RequestPart("file") file: MultipartFile): ReceiptView =
        receipts.add(orgId, expenseId, file.originalFilename, file.bytes)

    @GetMapping
    fun listReceipts(@PathVariable orgId: UUID, @PathVariable expenseId: UUID): List<ReceiptView> = receipts.list(orgId, expenseId)

    @Operation(summary = "Download a receipt. Served as an attachment with its detected type; never cached.")
    @GetMapping("/{receiptId}/content")
    fun receiptContent(@PathVariable orgId: UUID, @PathVariable expenseId: UUID, @PathVariable receiptId: UUID): ResponseEntity<ByteArray> {
        val c = receipts.content(orgId, expenseId, receiptId)
        return ResponseEntity.ok()
            .contentType(MediaType.parseMediaType(c.contentType))
            .header("Content-Disposition", ContentDisposition.attachment().filename(c.fileName, Charsets.UTF_8).build().toString())
            .header("X-Content-Type-Options", "nosniff")
            .cacheControl(CacheControl.noStore())
            .body(c.bytes)
    }

    @Operation(summary = "Remove a receipt from a DRAFT expense. Author only.")
    @DeleteMapping("/{receiptId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun removeReceipt(@PathVariable orgId: UUID, @PathVariable expenseId: UUID, @PathVariable receiptId: UUID) =
        receipts.remove(orgId, expenseId, receiptId)
}
