package com.fincore.imports.application

import com.fincore.shared.features.FeatureFlags
import com.fincore.shared.features.Feature
import com.fincore.shared.events.ProductEvents
import com.fincore.shared.events.ProductEvent
import com.fincore.audit.application.AuditEntry
import com.fincore.audit.application.AuditService
import com.fincore.authorization.AccessGuard
import com.fincore.authorization.Permission
import com.fincore.financialdata.application.SourceAccountService
import com.fincore.imports.domain.ColumnMapping
import com.fincore.imports.infrastructure.FileInspector
import com.fincore.imports.infrastructure.FileScanner
import com.fincore.imports.infrastructure.ScanStatus
import com.fincore.shared.paging.PageRequest
import com.fincore.shared.paging.PageResponse
import com.fincore.shared.domain.BusinessRuleException
import com.fincore.shared.domain.ServiceUnavailableException
import com.fincore.shared.domain.ConflictException
import com.fincore.shared.domain.NotFoundException
import com.fincore.shared.domain.ValidationException
import com.fincore.shared.idempotency.IdempotencyService
import com.fincore.shared.idempotency.StoredResponse
import com.fincore.shared.infrastructure.Hashing
import com.fincore.shared.infrastructure.Json
import com.fincore.shared.outbox.OutboxPublisher
import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.dao.DuplicateKeyException
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import org.springframework.transaction.support.TransactionTemplate
import tools.jackson.module.kotlin.readValue
import java.sql.ResultSet
import java.time.Instant
import java.util.UUID

@ConfigurationProperties(prefix = "fincore.imports")
data class ImportProperties(
    val maxFileBytes: Long = 10L * 1024 * 1024,
    val maxRows: Int = 100_000,
    val maxProcessingAttempts: Int = 3,
)

data class ImportJobView(
    val id: UUID, val accountId: UUID, val fileName: String, val fileSize: Long, val fileSha256: String, val format: String,
    val allowPartial: Boolean, val scanStatus: String, val status: String, val totalRows: Int?, val acceptedRows: Int?,
    val duplicateRows: Int?, val rejectedRows: Int?, val failureReason: String?, val attempts: Int,
    val createdAt: Instant, val startedAt: Instant?, val completedAt: Instant?, val uploadedBy: UUID,
)

data class ImportErrorView(val rowNumber: Int, val code: String, val message: String, val rawRow: Map<String, Any?>?)

/** [mapping] is null when nothing was imported yet into the account (or the feature is off). */
data class SuggestedMapping(val mapping: ColumnMapping? = null, val format: String? = null, val lastImportedAt: Instant? = null)

data class ImportCommand(
    val orgId: UUID, val accountId: UUID, val fileName: String?, val bytes: ByteArray, val mapping: ColumnMapping,
    val allowPartial: Boolean, val idempotencyKey: String?,
)

/**
 * Steps 1-6 of the import pipeline run synchronously (authorization, real type, size, structure
 * of the mapping, scan, secure storage); parsing/normalization/persistence (7-13) run in a
 * restart-safe worker triggered through the transactional outbox.
 */
@Service
class ImportService(
    private val jdbc: JdbcClient,
    private val guard: AccessGuard,
    private val accounts: SourceAccountService,
    private val scanner: FileScanner,
    private val outbox: OutboxPublisher,
    private val audit: AuditService,
    private val idempotency: IdempotencyService,
    private val props: ImportProperties,
    private val transactionTemplate: TransactionTemplate,
    private val flags: FeatureFlags,
    private val product: ProductEvents,
) {
    fun create(cmd: ImportCommand): StoredResponse {
        // Early check (no transaction yet): reject before reading the file or reserving the idempotency key.
        val access = guard.authorize(cmd.orgId, Permission.IMPORT_CREATE)
        if (cmd.bytes.size > props.maxFileBytes) throw ValidationException("The file exceeds ${props.maxFileBytes} bytes", code = "FILE_TOO_LARGE")
        val fileName = FileInspector.sanitizeFileName(cmd.fileName)
        val format = FileInspector.detect(fileName, cmd.bytes)
        cmd.mapping.validate()
        val sha = Hashing.sha256Hex(cmd.bytes)
        val run = {
            StoredResponse(202, Json.write(createInTransaction(cmd, access.userId, fileName, format.name, sha)))
        }
        return if (cmd.idempotencyKey != null) {
            val fingerprint = listOf(cmd.orgId, cmd.accountId, sha, Json.write(cmd.mapping), cmd.allowPartial).joinToString("|")
            idempotency.execute("import.create", access.userId, cmd.idempotencyKey, fingerprint, run)
        } else {
            transactionTemplate.execute { run() }!!
        }
    }

    private fun createInTransaction(cmd: ImportCommand, userId: UUID, fileName: String, format: String, sha: String): ImportJobView {
        guard.require(cmd.orgId, Permission.IMPORT_CREATE) // re-checked in the transaction, which also enters the RLS context
        accounts.findAccount(cmd.orgId, cmd.accountId, lockForShare = true)
        existingActiveImport(cmd.accountId, sha)?.let {
            throw ConflictException("This file was already imported into this account (import $it)", "DUPLICATE_FILE")
        }
        val scan = scanner.scan(cmd.bytes)
        if (scan == ScanStatus.INFECTED) throw BusinessRuleException("The file was rejected by the malware scanner", "FILE_INFECTED")
        // Fail closed: when a scanner is configured but cannot give a verdict, the file is not accepted.
        if (scan == ScanStatus.ERROR) throw ServiceUnavailableException("The malware scanner is unavailable; retry later", "SCAN_UNAVAILABLE")
        val reused = lastMapping(cmd.orgId, cmd.accountId)?.mapping == cmd.mapping
        val id = UUID.randomUUID()
        try {
            jdbc.sql(
                """
                INSERT INTO import_job (id, organization_id, account_id, uploaded_by, file_name, file_size, file_sha256, format, mapping,
                                        allow_partial, scan_status, status)
                VALUES (:id, :org, :acc, :u, :name, :size, :sha, :fmt, CAST(:mapping AS jsonb), :partial, :scan, 'PENDING')
                """.trimIndent(),
            ).param("id", id).param("org", cmd.orgId).param("acc", cmd.accountId).param("u", userId).param("name", fileName)
                .param("size", cmd.bytes.size.toLong()).param("sha", sha).param("fmt", format).param("mapping", Json.write(cmd.mapping))
                .param("partial", cmd.allowPartial).param("scan", scan.name).update()
        } catch (e: DuplicateKeyException) {
            throw ConflictException("This file is already being imported into this account", "DUPLICATE_FILE")
        }
        jdbc.sql("INSERT INTO import_file (import_job_id, content) VALUES (:id, :c)").param("id", id).param("c", cmd.bytes).update()
        outbox.publish(ImportProcessor.EVENT_TYPE, "import_job", id.toString(), cmd.orgId, mapOf("importJobId" to id.toString()))
        audit.record(AuditEntry("import.created", actorUserId = userId, organizationId = cmd.orgId, objectType = "import_job", objectId = id.toString(),
            metadata = mapOf("accountId" to cmd.accountId.toString(), "fileName" to fileName, "fileSize" to cmd.bytes.size, "sha256" to sha, "format" to format)))
        product.record(ProductEvent.IMPORT_SUBMITTED, cmd.orgId, userId, mapOf("format" to format, "mapping" to if (reused) "REUSED" else "NEW"))
        return load(cmd.orgId, id)
    }

    private fun existingActiveImport(accountId: UUID, sha: String): UUID? = jdbc.sql(
        "SELECT id FROM import_job WHERE account_id = :a AND file_sha256 = :s AND status IN ('PENDING','PROCESSING','COMPLETED','COMPLETED_WITH_ERRORS') LIMIT 1",
    ).param("a", accountId).param("s", sha).query(UUID::class.java).optional().orElse(null)

    /** Columns of the last import this account accepted, so the next statement does not have to describe them again. */
    @Transactional(readOnly = true)
    fun suggestedMapping(orgId: UUID, accountId: UUID): SuggestedMapping {
        guard.require(orgId, Permission.IMPORT_CREATE)
        accounts.findAccount(orgId, accountId)
        return if (flags.isEnabled(Feature.IMPORT_MAPPING_MEMORY, orgId)) lastMapping(orgId, accountId) ?: SuggestedMapping() else SuggestedMapping()
    }

    private fun lastMapping(orgId: UUID, accountId: UUID): SuggestedMapping? = jdbc.sql(
        """
        SELECT mapping::text, format, completed_at FROM import_job
        WHERE organization_id = :org AND account_id = :acc AND status IN ('COMPLETED', 'COMPLETED_WITH_ERRORS') AND accepted_rows > 0
        ORDER BY completed_at DESC, id LIMIT 1
        """.trimIndent(),
    ).param("org", orgId).param("acc", accountId)
        .query { rs, _ -> SuggestedMapping(Json.mapper.readValue<ColumnMapping>(rs.getString(1)), rs.getString(2), rs.getTimestamp(3).toInstant()) }
        .optional().orElse(null)

    @Transactional(readOnly = true)
    fun get(orgId: UUID, id: UUID): ImportJobView {
        guard.require(orgId, Permission.IMPORT_READ)
        return load(orgId, id)
    }

    @Transactional(readOnly = true)
    fun list(orgId: UUID, accountId: UUID?, status: String?, page: PageRequest): PageResponse<ImportJobView> {
        guard.require(orgId, Permission.IMPORT_READ)
        val where = "WHERE organization_id = :org AND (CAST(:acc AS uuid) IS NULL OR account_id = :acc) AND (CAST(:st AS text) IS NULL OR status = :st)"
        val total = jdbc.sql("SELECT count(*) FROM import_job $where").param("org", orgId).param("acc", accountId).param("st", status)
            .query(Long::class.java).single()
        val items = jdbc.sql("SELECT * FROM import_job $where ORDER BY created_at DESC, id LIMIT :l OFFSET :o")
            .param("org", orgId).param("acc", accountId).param("st", status).param("l", page.size).param("o", page.offset).query(::map).list()
        return PageResponse.of(items, page, total)
    }

    @Transactional(readOnly = true)
    fun errors(orgId: UUID, id: UUID, page: PageRequest): PageResponse<ImportErrorView> {
        guard.require(orgId, Permission.IMPORT_READ)
        load(orgId, id)
        val total = jdbc.sql("SELECT count(*) FROM import_error WHERE import_job_id = :id AND organization_id = :org")
            .param("id", id).param("org", orgId).query(Long::class.java).single()
        val items = jdbc.sql(
            "SELECT row_number, error_code, message, raw_row::text FROM import_error WHERE import_job_id = :id AND organization_id = :org ORDER BY row_number, id LIMIT :l OFFSET :o",
        ).param("id", id).param("org", orgId).param("l", page.size).param("o", page.offset).query { rs, _ ->
            ImportErrorView(rs.getInt(1), rs.getString(2), rs.getString(3), rs.getString(4)?.let { Json.mapper.readValue<Map<String, Any?>>(it) })
        }.list()
        return PageResponse.of(items, page, total)
    }

    /** Only FAILED (technical failure) jobs can be retried; REJECTED files need a corrected upload. */
    @Transactional
    fun retry(orgId: UUID, id: UUID): ImportJobView {
        val access = guard.require(orgId, Permission.IMPORT_CREATE)
        val updated = jdbc.sql(
            "UPDATE import_job SET status = 'PENDING', failure_reason = NULL, attempts = 0 WHERE id = :id AND organization_id = :org AND status = 'FAILED'",
        ).param("id", id).param("org", orgId).update()
        if (updated == 0) {
            load(orgId, id) // 404 if absent
            throw ConflictException("Only failed imports can be retried", "IMPORT_NOT_RETRYABLE")
        }
        // The original file of a failed import is deleted once its retention period is over (ADR-0018); the
        // exception rolls the status change back.
        val fileKept = jdbc.sql("SELECT count(*) FROM import_file WHERE import_job_id = :id").param("id", id).query(Long::class.java).single() > 0
        if (!fileKept) throw ConflictException("The original file is no longer retained; upload it again", "IMPORT_FILE_PURGED")
        outbox.publish(ImportProcessor.EVENT_TYPE, "import_job", id.toString(), orgId, mapOf("importJobId" to id.toString()))
        audit.record(AuditEntry("import.retried", actorUserId = access.userId, organizationId = orgId, objectType = "import_job", objectId = id.toString()))
        return load(orgId, id)
    }

    private fun load(orgId: UUID, id: UUID): ImportJobView =
        jdbc.sql("SELECT * FROM import_job WHERE id = :id AND organization_id = :org").param("id", id).param("org", orgId)
            .query(::map).optional().orElseThrow { NotFoundException("Import not found") }

    private fun map(rs: ResultSet, @Suppress("UNUSED_PARAMETER") n: Int) = ImportJobView(
        rs.getObject("id", UUID::class.java), rs.getObject("account_id", UUID::class.java), rs.getString("file_name"), rs.getLong("file_size"),
        rs.getString("file_sha256"), rs.getString("format"), rs.getBoolean("allow_partial"), rs.getString("scan_status"), rs.getString("status"),
        rs.getObject("total_rows") as Int?, rs.getObject("accepted_rows") as Int?, rs.getObject("duplicate_rows") as Int?,
        rs.getObject("rejected_rows") as Int?, rs.getString("failure_reason"), rs.getInt("attempts"), rs.getTimestamp("created_at").toInstant(),
        rs.getTimestamp("started_at")?.toInstant(), rs.getTimestamp("completed_at")?.toInstant(), rs.getObject("uploaded_by", UUID::class.java),
    )
}
