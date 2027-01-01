package com.fincore.imports.application

import com.fincore.shared.events.ProductEvents
import com.fincore.shared.events.ProductEvent
import com.fincore.shared.events.IntegrationEvents
import com.fincore.audit.application.AuditEntry
import com.fincore.audit.application.AuditOutcome
import com.fincore.audit.application.AuditService
import com.fincore.imports.domain.ColumnMapping
import com.fincore.imports.domain.FileRejectedException
import com.fincore.imports.domain.NormalizedRecord
import com.fincore.imports.domain.RecordNormalizer
import com.fincore.imports.domain.RowError
import com.fincore.imports.domain.RowResult
import com.fincore.imports.infrastructure.CsvTableReader
import com.fincore.imports.infrastructure.XlsxTableReader
import com.fincore.shared.infrastructure.Hashing
import com.fincore.shared.infrastructure.Json
import com.fincore.shared.outbox.OutboxEvent
import com.fincore.shared.outbox.OutboxHandler
import io.micrometer.core.instrument.MeterRegistry
import io.micrometer.core.instrument.Timer
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Component
import org.springframework.transaction.support.TransactionTemplate
import tools.jackson.module.kotlin.readValue
import java.sql.Date
import java.time.Clock
import java.time.LocalDate
import java.util.UUID

/**
 * Import worker (pipeline steps 7-13). Restart safety and idempotency:
 *  - the job row is locked FOR UPDATE and finished jobs are skipped (duplicate events are no-ops);
 *  - parsing, all inserts, the error report and the final status commit in ONE transaction:
 *    a crash leaves no partial data, and the outbox redelivers the event;
 *  - unique indexes (external ref / fingerprint per account) make re-processing harmless.
 * Technical failures are retried by the outbox; after [ImportProperties.maxProcessingAttempts]
 * the job is marked FAILED and can be retried explicitly.
 */
@Component
class ImportProcessor(
    private val jdbc: JdbcClient,
    private val named: NamedParameterJdbcTemplate,
    private val transactionTemplate: TransactionTemplate,
    @Qualifier("requiresNewTransactionTemplate") private val requiresNew: TransactionTemplate,
    private val audit: AuditService,
    private val props: ImportProperties,
    private val clock: Clock,
    private val meters: MeterRegistry,
    private val events: IntegrationEvents,
    private val product: ProductEvents,
) : OutboxHandler {
    private val log = LoggerFactory.getLogger(javaClass)
    override val eventType = EVENT_TYPE

    override fun handle(event: OutboxEvent) {
        val jobId = UUID.fromString(Json.mapper.readTree(event.payload).get("importJobId").asString())
        val sample = Timer.start(meters)
        try {
            transactionTemplate.executeWithoutResult { process(jobId) }
            sample.stop(meters.timer("fincore.import.duration", "result", "processed"))
        } catch (e: Exception) {
            sample.stop(meters.timer("fincore.import.duration", "result", "error"))
            log.warn("Import {} processing failed: {}", jobId, e.javaClass.simpleName)
            val attempts = requiresNew.execute {
                jdbc.sql(
                    "UPDATE import_job SET attempts = attempts + 1, failure_reason = :r WHERE id = :id AND status IN ('PENDING','PROCESSING') RETURNING attempts",
                ).param("r", "Processing error (${e.javaClass.simpleName})").param("id", jobId).query(Int::class.java).optional().orElse(null)
            } ?: return
            if (attempts >= props.maxProcessingAttempts) {
                requiresNew.executeWithoutResult {
                    val org = jdbc.sql("UPDATE import_job SET status = 'FAILED', completed_at = now() WHERE id = :id RETURNING organization_id")
                        .param("id", jobId).query(UUID::class.java).single()
                    audit.record(AuditEntry("import.failed", AuditOutcome.FAILURE, organizationId = org, objectType = "import_job", objectId = jobId.toString(),
                        metadata = mapOf("attempts" to attempts)))
                }
                meters.counter("fincore.import.failed").increment()
                return
            }
            throw e
        }
    }

    private data class Job(val id: UUID, val orgId: UUID, val accountId: UUID, val format: String, val mapping: ColumnMapping,
                           val allowPartial: Boolean, val status: String, val currency: String, val uploadedBy: UUID)

    private fun process(jobId: UUID) {
        val job = jdbc.sql(
            """
            SELECT j.id, j.organization_id, j.account_id, j.format, j.mapping::text AS mapping, j.allow_partial, j.status, a.currency, j.uploaded_by
            FROM import_job j JOIN financial_account a ON a.id = j.account_id WHERE j.id = :id FOR UPDATE OF j
            """.trimIndent(),
        ).param("id", jobId).query { rs, _ ->
            Job(rs.getObject(1, UUID::class.java), rs.getObject(2, UUID::class.java), rs.getObject(3, UUID::class.java), rs.getString(4),
                Json.mapper.readValue(rs.getString(5)), rs.getBoolean(6), rs.getString(7), rs.getString(8), rs.getObject(9, UUID::class.java))
        }.optional().orElse(null) ?: return
        if (job.status != "PENDING" && job.status != "PROCESSING") return // already processed: duplicate delivery
        jdbc.sql("UPDATE import_job SET status = 'PROCESSING', started_at = coalesce(started_at, now()) WHERE id = :id").param("id", jobId).update()
        val bytes = jdbc.sql("SELECT content FROM import_file WHERE import_job_id = :id").param("id", jobId).query(ByteArray::class.java).single()!!

        val ok = ArrayList<NormalizedRecord>()
        val errors = ArrayList<RowError>()
        try {
            val reader = if (job.format == "XLSX") XlsxTableReader else CsvTableReader
            val rows = reader.read(bytes, job.mapping, props.maxRows) { headers ->
                val missing = job.mapping.requiredColumns().filter { it !in headers }
                if (missing.isNotEmpty()) throw FileRejectedException("MISSING_COLUMNS", "Colonnes absentes : ${missing.joinToString(", ").take(400)}")
            }
            val normalizer = RecordNormalizer(job.mapping, job.currency, LocalDate.now(clock))
            for (row in rows) {
                when (val r = normalizer.normalize(row)) {
                    is RowResult.Ok -> ok += r.record
                    is RowResult.Error -> errors += r.error
                }
            }
        } catch (e: FileRejectedException) {
            insertErrors(job, listOf(RowError(0, e.code, e.message ?: e.code, emptyMap())))
            finish(job, "REJECTED", 0, 0, 0, 0, e.message)
            meters.counter("fincore.import.rejected", "reason", e.code).increment()
            return
        }

        val total = ok.size + errors.size
        if (total == 0) {
            insertErrors(job, listOf(RowError(0, "NO_DATA", "Le fichier ne contient aucune ligne de données", emptyMap())))
            finish(job, "REJECTED", 0, 0, 0, 0, "Le fichier ne contient aucune ligne de données")
            return
        }
        if (errors.isNotEmpty() && !job.allowPartial) {
            insertErrors(job, errors)
            finish(job, "REJECTED", total, 0, 0, errors.size, "${errors.size} ligne(s) invalide(s) ; import partiel non autorisé")
            meters.counter("fincore.import.rejected", "reason", "INVALID_ROWS").increment()
            return
        }
        val duplicates = insertTransactions(job, ok)
        insertErrors(job, errors + duplicates)
        val accepted = ok.size - duplicates.size
        finish(job, if (errors.isEmpty()) "COMPLETED" else "COMPLETED_WITH_ERRORS", total, accepted, duplicates.size, errors.size, null)
    }

    /** Batch insert with ON CONFLICT DO NOTHING; rows skipped by a unique index are reported as duplicates. */
    private fun insertTransactions(job: Job, records: List<NormalizedRecord>): List<RowError> {
        val occurrences = HashMap<String, Int>()
        val params = records.map { r ->
            val key = if (r.externalRef != null) {
                "ref|${job.accountId}|${r.externalRef}"
            } else {
                val base = "fp|${job.accountId}|${r.bookingDate}|${r.amountMinor}|${r.currency}|${RecordNormalizer.fingerprintText(r.description)}"
                // Identical lines inside one file are legitimate (two equal payments the same day):
                // the occurrence index keeps them distinct while a re-import maps them to the same keys.
                "$base|${occurrences.merge(base, 1, Int::plus)}"
            }
            MapSqlParameterSource()
                .addValue("id", UUID.randomUUID()).addValue("org", job.orgId).addValue("acc", job.accountId).addValue("job", job.id)
                .addValue("row", r.rowNumber).addValue("ref", r.externalRef).addValue("bd", Date.valueOf(r.bookingDate))
                .addValue("vd", r.valueDate?.let { Date.valueOf(it) }).addValue("amt", r.amountMinor).addValue("cur", r.currency)
                .addValue("descr", r.description).addValue("type", r.type).addValue("fp", Hashing.sha256Hex(key))
                .addValue("orig", Json.write(r.original))
        }
        val sql = """
            INSERT INTO financial_transaction (id, organization_id, account_id, import_job_id, source_row_number, external_ref, booking_date,
                value_date, amount_minor, currency, description, transaction_type, dedup_fingerprint, original_data)
            VALUES (:id, :org, :acc, :job, :row, :ref, :bd, :vd, :amt, :cur, :descr, :type, :fp, CAST(:orig AS jsonb))
            ON CONFLICT DO NOTHING
        """.trimIndent()
        val duplicates = ArrayList<RowError>()
        params.chunked(500).forEachIndexed { chunkIndex, chunk ->
            val counts = named.batchUpdate(sql, chunk.toTypedArray())
            counts.forEachIndexed { i, c ->
                if (c == 0) {
                    val r = records[chunkIndex * 500 + i]
                    duplicates += RowError(r.rowNumber, "DUPLICATE",
                        if (r.externalRef != null) "Une transaction de référence ${r.externalRef.take(60)} existe déjà" else "Transaction identique déjà importée",
                        r.original)
                }
            }
        }
        return duplicates
    }

    private fun insertErrors(job: Job, errors: List<RowError>) {
        if (errors.isEmpty()) return
        val sql = "INSERT INTO import_error (import_job_id, organization_id, row_number, error_code, message, raw_row) VALUES (:job, :org, :row, :code, :msg, CAST(:raw AS jsonb))"
        errors.sortedBy { it.rowNumber }.chunked(500).forEach { chunk ->
            named.batchUpdate(sql, chunk.map {
                MapSqlParameterSource().addValue("job", job.id).addValue("org", job.orgId).addValue("row", it.rowNumber)
                    .addValue("code", it.code).addValue("msg", it.message.take(500))
                    .addValue("raw", if (it.original.isEmpty()) null else Json.write(it.original.mapValues { (_, v) -> v?.take(200) }))
            }.toTypedArray())
        }
    }

    private fun finish(job: Job, status: String, total: Int, accepted: Int, duplicates: Int, rejected: Int, reason: String?) {
        jdbc.sql(
            """
            UPDATE import_job SET status = :st, total_rows = :t, accepted_rows = :a, duplicate_rows = :d, rejected_rows = :r,
                   failure_reason = :reason, completed_at = now() WHERE id = :id
            """.trimIndent(),
        ).param("st", status).param("t", total).param("a", accepted).param("d", duplicates).param("r", rejected)
            .param("reason", reason?.take(500)).param("id", job.id).update()
        audit.record(AuditEntry(if (status == "REJECTED") "import.rejected" else "import.completed",
            if (status == "REJECTED") AuditOutcome.FAILURE else AuditOutcome.SUCCESS,
            actorUserId = job.uploadedBy, organizationId = job.orgId, objectType = "import_job", objectId = job.id.toString(),
            metadata = mapOf("status" to status, "total" to total, "accepted" to accepted, "duplicates" to duplicates, "rejected" to rejected)))
        events.publish(job.orgId, if (status == "REJECTED") "import.rejected" else "import.completed", mapOf(
            "importJobId" to job.id.toString(), "accountId" to job.accountId.toString(), "status" to status,
            "totalRows" to total, "acceptedRows" to accepted, "duplicateRows" to duplicates, "rejectedRows" to rejected,
        ))
        product.record(ProductEvent.IMPORT_FINISHED, job.orgId, job.uploadedBy, mapOf("result" to status))
        meters.counter("fincore.import.rows", "outcome", "accepted").increment(accepted.toDouble())
        meters.counter("fincore.import.rows", "outcome", "duplicate").increment(duplicates.toDouble())
        meters.counter("fincore.import.rows", "outcome", "rejected").increment(rejected.toDouble())
    }

    companion object {
        const val EVENT_TYPE = "import.requested"
    }
}
