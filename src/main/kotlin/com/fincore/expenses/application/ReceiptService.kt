package com.fincore.expenses.application

import com.fincore.audit.application.AuditEntry
import com.fincore.audit.application.AuditService
import com.fincore.authorization.AccessGuard
import com.fincore.authorization.Permission
import com.fincore.expenses.domain.ExpenseStatus
import com.fincore.imports.infrastructure.FileInspector
import com.fincore.imports.infrastructure.FileScanner
import com.fincore.imports.infrastructure.ScanStatus
import com.fincore.shared.domain.BusinessRuleException
import com.fincore.shared.domain.ConflictException
import com.fincore.shared.domain.ForbiddenException
import com.fincore.shared.domain.NotFoundException
import com.fincore.shared.domain.ServiceUnavailableException
import com.fincore.shared.domain.ValidationException
import com.fincore.shared.infrastructure.FieldEncryptor
import com.fincore.shared.infrastructure.Hashing
import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.dao.DuplicateKeyException
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.sql.ResultSet
import java.time.Instant
import java.util.UUID

@ConfigurationProperties(prefix = "fincore.receipts")
data class ReceiptProperties(
    val maxFileBytes: Long = 10L * 1024 * 1024,
    val maxPerExpense: Int = 5,
)

data class ReceiptView(
    val id: UUID, val expenseId: UUID, val fileName: String, val contentType: String, val fileSize: Long,
    val fileSha256: String, val scanStatus: String, val uploadedBy: UUID, val createdAt: Instant,
)

data class ReceiptContent(val fileName: String, val contentType: String, val bytes: ByteArray)

/**
 * Receipts attached to an expense (ADR-0023): photos or PDFs taken from the mobile app or the web.
 *
 * Accepted only while the expense is a DRAFT, from its author, so the evidence an approver decides on cannot change
 * under them. The real type is read from the content (JPEG, PNG, PDF), never trusted from the name or the client's
 * declared type; the file is scanned like an import (fail closed when the scanner cannot answer) and stored encrypted,
 * bound to its row. Downloads are served as attachments with the detected type only.
 */
@Service
class ReceiptService(
    private val jdbc: JdbcClient,
    private val guard: AccessGuard,
    private val scanner: FileScanner,
    private val encryptor: FieldEncryptor,
    private val audit: AuditService,
    private val props: ReceiptProperties,
) {
    @Transactional
    fun add(orgId: UUID, expenseId: UUID, fileName: String?, bytes: ByteArray): ReceiptView {
        val access = guard.require(orgId, Permission.EXPENSE_CREATE)
        if (bytes.isEmpty()) throw ValidationException("The file is empty", code = "EMPTY_FILE")
        if (bytes.size > props.maxFileBytes) throw ValidationException("The file exceeds ${props.maxFileBytes} bytes", code = "FILE_TOO_LARGE")
        val type = detectType(bytes)
        val expense = lockDraftOfAuthor(orgId, expenseId, access.userId, "attach a receipt to")
        val count = jdbc.sql("SELECT count(*) FROM expense_receipt WHERE organization_id = :org AND expense_id = :e")
            .param("org", orgId).param("e", expense).query(Long::class.java).single()
        if (count >= props.maxPerExpense) throw BusinessRuleException("An expense holds at most ${props.maxPerExpense} receipts", "TOO_MANY_RECEIPTS")

        val scan = scanner.scan(bytes)
        if (scan == ScanStatus.INFECTED) throw BusinessRuleException("The file was rejected by the malware scanner", "FILE_INFECTED")
        if (scan == ScanStatus.ERROR) throw ServiceUnavailableException("The malware scanner is unavailable; retry later", "SCAN_UNAVAILABLE")

        val id = UUID.randomUUID()
        val name = FileInspector.sanitizeFileName(fileName).take(200)
        val sha = Hashing.sha256Hex(bytes)
        val sealed = encryptor.encrypt(bytes, contentContext(id))
        try {
            jdbc.sql(
                """
                INSERT INTO expense_receipt (id, organization_id, expense_id, uploaded_by, file_name, content_type, file_size, file_sha256,
                                             scan_status, key_id, content_encrypted)
                VALUES (:id, :org, :e, :u, :name, :type, :size, :sha, :scan, :key, :content)
                """.trimIndent(),
            ).param("id", id).param("org", orgId).param("e", expenseId).param("u", access.userId).param("name", name)
                .param("type", type).param("size", bytes.size.toLong()).param("sha", sha).param("scan", scan.name)
                .param("key", encryptor.keyIdOf(sealed)).param("content", sealed).update()
        } catch (e: DuplicateKeyException) {
            throw ConflictException("This file is already attached to the expense", "DUPLICATE_RECEIPT")
        }
        audit.record(AuditEntry("expense.receipt.added", actorUserId = access.userId, organizationId = orgId, objectType = "expense",
            objectId = expenseId.toString(), metadata = mapOf("receiptId" to id.toString(), "contentType" to type, "fileSize" to bytes.size, "sha256" to sha)))
        return load(orgId, expenseId, id)
    }

    @Transactional(readOnly = true)
    fun list(orgId: UUID, expenseId: UUID): List<ReceiptView> {
        guard.require(orgId, Permission.EXPENSE_READ)
        requireExpense(orgId, expenseId)
        return jdbc.sql("$SELECT WHERE organization_id = :org AND expense_id = :e ORDER BY created_at, id")
            .param("org", orgId).param("e", expenseId).query(::map).list()
    }

    @Transactional(readOnly = true)
    fun content(orgId: UUID, expenseId: UUID, receiptId: UUID): ReceiptContent {
        guard.require(orgId, Permission.EXPENSE_READ)
        val row = jdbc.sql(
            "SELECT file_name, content_type, content_encrypted FROM expense_receipt WHERE id = :id AND organization_id = :org AND expense_id = :e",
        ).param("id", receiptId).param("org", orgId).param("e", expenseId)
            .query { rs, _ -> Triple(rs.getString(1), rs.getString(2), rs.getBytes(3)) }.optional()
            .orElseThrow { NotFoundException("Receipt not found") }
        return ReceiptContent(row.first, row.second, encryptor.decrypt(row.third, contentContext(receiptId)))
    }

    @Transactional
    fun remove(orgId: UUID, expenseId: UUID, receiptId: UUID) {
        val access = guard.require(orgId, Permission.EXPENSE_CREATE)
        lockDraftOfAuthor(orgId, expenseId, access.userId, "remove a receipt from")
        val n = jdbc.sql("DELETE FROM expense_receipt WHERE id = :id AND organization_id = :org AND expense_id = :e")
            .param("id", receiptId).param("org", orgId).param("e", expenseId).update()
        if (n == 0) throw NotFoundException("Receipt not found")
        audit.record(AuditEntry("expense.receipt.removed", actorUserId = access.userId, organizationId = orgId, objectType = "expense",
            objectId = expenseId.toString(), metadata = mapOf("receiptId" to receiptId.toString())))
    }

    /** Locks the expense row so a concurrent submit cannot slip between the check and the change. */
    private fun lockDraftOfAuthor(orgId: UUID, expenseId: UUID, userId: UUID, verb: String): UUID {
        val (status, author) = jdbc.sql("SELECT status, created_by FROM expense WHERE id = :id AND organization_id = :org FOR UPDATE")
            .param("id", expenseId).param("org", orgId)
            .query { rs, _ -> ExpenseStatus.valueOf(rs.getString(1)) to rs.getObject(2, UUID::class.java) }.optional()
            .orElseThrow { NotFoundException("Expense not found") }
        if (author != userId) throw ForbiddenException("Only the author can $verb an expense")
        if (!status.editable) throw ConflictException("Receipts can only change while the expense is a draft", "INVALID_EXPENSE_STATE")
        return expenseId
    }

    private fun requireExpense(orgId: UUID, expenseId: UUID) {
        val exists = jdbc.sql("SELECT count(*) FROM expense WHERE id = :id AND organization_id = :org").param("id", expenseId).param("org", orgId)
            .query(Long::class.java).single() > 0
        if (!exists) throw NotFoundException("Expense not found")
    }

    private fun load(orgId: UUID, expenseId: UUID, id: UUID): ReceiptView =
        jdbc.sql("$SELECT WHERE id = :id AND organization_id = :org AND expense_id = :e").param("id", id).param("org", orgId).param("e", expenseId)
            .query(::map).single()

    private fun map(rs: ResultSet, @Suppress("UNUSED_PARAMETER") n: Int) = ReceiptView(
        rs.getObject("id", UUID::class.java), rs.getObject("expense_id", UUID::class.java), rs.getString("file_name"), rs.getString("content_type"),
        rs.getLong("file_size"), rs.getString("file_sha256"), rs.getString("scan_status"), rs.getObject("uploaded_by", UUID::class.java),
        rs.getTimestamp("created_at").toInstant(),
    )

    companion object {
        private const val SELECT =
            "SELECT id, expense_id, file_name, content_type, file_size, file_sha256, scan_status, uploaded_by, created_at FROM expense_receipt"

        /** Encryption context: a receipt's ciphertext only decrypts in its own row. */
        fun contentContext(id: UUID) = "expense_receipt.content_encrypted:$id"

        private val JPEG = byteArrayOf(0xFF.toByte(), 0xD8.toByte(), 0xFF.toByte())
        private val PNG = byteArrayOf(0x89.toByte(), 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A)
        private val PDF = "%PDF-".toByteArray(Charsets.US_ASCII)

        /** Content type from the leading bytes; anything else is refused whatever its name says. */
        fun detectType(bytes: ByteArray): String = when {
            startsWith(bytes, JPEG) -> "image/jpeg"
            startsWith(bytes, PNG) -> "image/png"
            startsWith(bytes, PDF) -> "application/pdf"
            else -> throw ValidationException("Only JPEG, PNG and PDF receipts are accepted", code = "UNSUPPORTED_FORMAT")
        }

        private fun startsWith(b: ByteArray, prefix: ByteArray) = b.size >= prefix.size && prefix.indices.all { b[it] == prefix[it] }
    }
}
