package com.fincore.reconciliation.application

import com.fincore.shared.events.ProductEvents
import com.fincore.shared.events.ProductEvent
import com.fincore.shared.events.IntegrationEvents
import com.fincore.audit.application.AuditEntry
import com.fincore.audit.application.AuditService
import com.fincore.authorization.AccessGuard
import com.fincore.authorization.Permission
import com.fincore.financialdata.application.SourceAccountService
import com.fincore.financialdata.application.SourceType
import com.fincore.reconciliation.domain.Candidate
import com.fincore.reconciliation.domain.MatchingEngine
import com.fincore.shared.paging.PageRequest
import com.fincore.shared.paging.PageResponse
import com.fincore.shared.domain.BusinessRuleException
import com.fincore.shared.domain.ConflictException
import com.fincore.shared.domain.ForbiddenException
import com.fincore.shared.domain.NotFoundException
import com.fincore.shared.domain.ValidationException
import com.fincore.shared.infrastructure.Json
import io.micrometer.core.instrument.MeterRegistry
import org.springframework.dao.DuplicateKeyException
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import tools.jackson.module.kotlin.readValue
import java.sql.Date
import java.sql.ResultSet
import java.time.Instant
import java.time.LocalDate
import java.time.temporal.ChronoUnit
import java.util.UUID
import kotlin.math.abs

data class MatchView(
    val id: UUID, val statementTransactionId: UUID, val bookTransactionId: UUID, val level: String, val confidence: Int, val status: String,
    val amountDifferenceMinor: Long, val dateDifferenceDays: Int, val runId: UUID?, val createdBy: UUID?, val createdAt: Instant,
    val note: String?, val decidedBy: UUID?, val decidedAt: Instant?, val reversedBy: UUID?, val reversedAt: Instant?,
    val reversalReason: String?, val version: Long,
)

data class ExceptionView(
    val id: UUID, val transactionId: UUID, val type: String, val status: String, val details: Map<String, Any?>,
    val runId: UUID?, val createdAt: Instant, val resolvedAt: Instant?, val resolvedBy: UUID?, val resolutionNote: String?,
)

data class RunView(
    val id: UUID, val statementAccountId: UUID, val bookAccountId: UUID, val from: LocalDate, val to: LocalDate,
    val status: String, val stats: Map<String, Any?>, val createdAt: Instant,
)

/**
 * Reconciliation use cases (REC-001..004). Integrity guarantees come from the database:
 * partial unique indexes ensure a transaction belongs to at most one CONFIRMED match and that
 * a pair has at most one open proposal; state transitions are compare-and-set UPDATEs, so two
 * concurrent approvals cannot both succeed. Runs on the same account pair are serialized with a
 * transaction-scoped advisory lock.
 */
@Service
class ReconciliationService(
    private val jdbc: JdbcClient,
    private val guard: AccessGuard,
    private val accounts: SourceAccountService,
    private val audit: AuditService,
    private val meters: MeterRegistry,
    private val events: IntegrationEvents,
    private val product: ProductEvents,
) {
    private val engine = MatchingEngine()

    private fun matchEvent(id: UUID, statementTx: UUID, bookTx: UUID, level: String, automatic: Boolean) = mapOf(
        "matchId" to id.toString(), "statementTransactionId" to statementTx.toString(), "bookTransactionId" to bookTx.toString(),
        "level" to level, "automatic" to automatic,
    )
    private val maxItemsPerSide = 20_000

    private data class Tx(
        val id: UUID, val accountId: UUID, val date: LocalDate, val amount: Long, val currency: String,
        val ref: String?, val description: String, val sourceType: SourceType,
    )

    private fun loadTx(orgId: UUID, id: UUID): Tx = jdbc.sql(
        """
        SELECT t.id, t.account_id, t.booking_date, t.amount_minor, t.currency, t.external_ref, t.description, s.type
        FROM financial_transaction t JOIN financial_account a ON a.id = t.account_id JOIN financial_source s ON s.id = a.source_id
        WHERE t.id = :id AND t.organization_id = :org
        """.trimIndent(),
    ).param("id", id).param("org", orgId).query { rs, _ ->
        Tx(
            rs.getObject(1, UUID::class.java), rs.getObject(2, UUID::class.java), rs.getDate(3).toLocalDate(), rs.getLong(4), rs.getString(5),
            rs.getString(6), rs.getString(7), SourceType.valueOf(rs.getString(8)),
        )
    }.optional().orElseThrow { NotFoundException("Transaction not found") }

    private fun isConfirmed(txId: UUID): Boolean = jdbc.sql(
        "SELECT count(*) FROM reconciliation_match WHERE status = 'CONFIRMED' AND (statement_transaction_id = :t OR book_transaction_id = :t)",
    ).param("t", txId).query(Long::class.java).single() > 0

    /** Manual association (REC-001): created as a proposal; confirmation requires an approver. */
    @Transactional
    fun createManualMatch(orgId: UUID, statementTxId: UUID, bookTxId: UUID, note: String?): MatchView {
        val access = guard.require(orgId, Permission.RECONCILIATION_MATCH)
        val s = loadTx(orgId, statementTxId)
        val b = loadTx(orgId, bookTxId)
        if (s.sourceType == SourceType.INTERNAL_BOOKS) throw BusinessRuleException("statementTransactionId must come from an external statement", "INVALID_MATCH_SIDE")
        if (b.sourceType != SourceType.INTERNAL_BOOKS) throw BusinessRuleException("bookTransactionId must come from internal books", "INVALID_MATCH_SIDE")
        if (s.currency != b.currency) throw BusinessRuleException("Transactions in different currencies cannot be matched", "CURRENCY_MISMATCH")
        if ((note?.length ?: 0) > 500) throw ValidationException("note exceeds 500 characters")
        if (isConfirmed(s.id) || isConfirmed(b.id)) throw ConflictException("One of the transactions is already reconciled", "ALREADY_RECONCILED")
        val id = UUID.randomUUID()
        try {
            jdbc.sql(
                """
                INSERT INTO reconciliation_match (id, organization_id, statement_transaction_id, book_transaction_id, level, confidence, status,
                                                  amount_difference_minor, date_difference_days, created_by, note)
                VALUES (:id, :org, :s, :b, 'MANUAL', 100, 'PROPOSED', :ad, :dd, :u, :note)
                """.trimIndent(),
            ).param("id", id).param("org", orgId).param("s", s.id).param("b", b.id).param("ad", s.amount - b.amount)
                .param("dd", abs(ChronoUnit.DAYS.between(s.date, b.date)).toInt()).param("u", access.userId).param("note", note?.trim()).update()
        } catch (e: DuplicateKeyException) {
            throw ConflictException("This pair is already proposed", "MATCH_ALREADY_PROPOSED")
        }
        audit.record(
            AuditEntry(
                "reconciliation.match.proposed", actorUserId = access.userId, organizationId = orgId, objectType = "reconciliation_match",
                objectId = id.toString(),
                metadata = mapOf(
                    "level" to "MANUAL", "statementTransactionId" to s.id.toString(), "bookTransactionId" to b.id.toString(),
                    "amountDifference" to (s.amount - b.amount),
                ),
            ),
        )
        return load(orgId, id)
    }

    /**
     * Approves a proposal. Separation of duties: a MANUAL match with an amount discrepancy cannot
     * be approved by the person who proposed it (four-eyes on risky associations).
     */
    @Transactional
    fun approve(orgId: UUID, matchId: UUID, expectedVersion: Long?): MatchView {
        val access = guard.require(orgId, Permission.RECONCILIATION_APPROVE)
        val pre = load(orgId, matchId)
        // Lock both transactions in a deterministic order: competing approvals touching the same
        // item serialize here instead of deadlocking on the unique index, then re-read the state.
        jdbc.sql("SELECT id FROM financial_transaction WHERE id IN (:s, :b) ORDER BY id FOR UPDATE")
            .param("s", pre.statementTransactionId).param("b", pre.bookTransactionId).query(UUID::class.java).list()
        val m = load(orgId, matchId)
        if (m.status != "PROPOSED") throw ConflictException("Only proposed matches can be approved (current: ${m.status})", "INVALID_MATCH_STATE")
        if (m.level == "MANUAL" && m.amountDifferenceMinor != 0L && m.createdBy == access.userId) {
            throw ForbiddenException("A match with an amount discrepancy must be approved by another person", "FOUR_EYES_REQUIRED")
        }
        val updated = try {
            jdbc.sql(
                """
                UPDATE reconciliation_match SET status = 'CONFIRMED', decided_by = :u, decided_at = now(), version = version + 1
                WHERE id = :id AND organization_id = :org AND status = 'PROPOSED' AND version = :v
                """.trimIndent(),
            ).param("u", access.userId).param("id", matchId).param("org", orgId).param("v", expectedVersion ?: m.version).update()
        } catch (e: DuplicateKeyException) {
            throw ConflictException("One of the transactions is already reconciled", "ALREADY_RECONCILED")
        }
        if (updated == 0) throw ConflictException("The match was modified concurrently. Reload and retry.", "CONCURRENT_MODIFICATION")
        // Other open proposals involving either transaction can no longer be confirmed.
        jdbc.sql(
            """
            UPDATE reconciliation_match SET status = 'SUPERSEDED', version = version + 1
            WHERE organization_id = :org AND status = 'PROPOSED' AND id <> :id
              AND (statement_transaction_id IN (:s, :b) OR book_transaction_id IN (:s, :b))
            """.trimIndent(),
        ).param("org", orgId).param("id", matchId).param("s", m.statementTransactionId).param("b", m.bookTransactionId).update()
        resolveExceptions(orgId, listOf(m.statementTransactionId, m.bookTransactionId), access.userId, "Reconciled by match $matchId")
        audit.record(
            AuditEntry(
                "reconciliation.match.approved", actorUserId = access.userId, organizationId = orgId, objectType = "reconciliation_match",
                objectId = matchId.toString(),
                metadata = mapOf("level" to m.level, "confidence" to m.confidence, "amountDifference" to m.amountDifferenceMinor),
            ),
        )
        events.publish(orgId, "reconciliation.match.confirmed", matchEvent(matchId, m.statementTransactionId, m.bookTransactionId, m.level, automatic = false))
        product.record(ProductEvent.MATCH_DECIDED, orgId, access.userId, mapOf("decision" to "APPROVED"))
        return load(orgId, matchId)
    }

    @Transactional
    fun reject(orgId: UUID, matchId: UUID, reason: String?): MatchView {
        val access = guard.require(orgId, Permission.RECONCILIATION_APPROVE)
        load(orgId, matchId)
        val n = jdbc.sql(
            """
            UPDATE reconciliation_match SET status = 'REJECTED', decided_by = :u, decided_at = now(), note = coalesce(:r, note), version = version + 1
            WHERE id = :id AND organization_id = :org AND status = 'PROPOSED'
            """.trimIndent(),
        ).param("u", access.userId).param("r", reason?.take(500)).param("id", matchId).param("org", orgId).update()
        if (n == 0) throw ConflictException("Only proposed matches can be rejected", "INVALID_MATCH_STATE")
        audit.record(
            AuditEntry(
                "reconciliation.match.rejected", actorUserId = access.userId, organizationId = orgId, objectType = "reconciliation_match",
                objectId = matchId.toString(), metadata = mapOf("reason" to reason),
            ),
        )
        product.record(ProductEvent.MATCH_DECIDED, orgId, access.userId, mapOf("decision" to "REJECTED"))
        return load(orgId, matchId)
    }

    /** REC-004: keeps the previous association in history, records author/date/justification and reopens both items. */
    @Transactional
    fun reverse(orgId: UUID, matchId: UUID, reason: String): MatchView {
        val access = guard.require(orgId, Permission.RECONCILIATION_REVERSE)
        val clean = reason.trim()
        if (clean.length < 10 || clean.length > 500) throw ValidationException("A justification of 10-500 characters is required", code = "REASON_REQUIRED")
        load(orgId, matchId)
        val n = jdbc.sql(
            """
            UPDATE reconciliation_match SET status = 'REVERSED', reversed_by = :u, reversed_at = now(), reversal_reason = :r, version = version + 1
            WHERE id = :id AND organization_id = :org AND status = 'CONFIRMED'
            """.trimIndent(),
        ).param("u", access.userId).param("r", clean).param("id", matchId).param("org", orgId).update()
        if (n == 0) throw ConflictException("Only confirmed matches can be reversed", "INVALID_MATCH_STATE")
        audit.record(
            AuditEntry(
                "reconciliation.match.reversed", actorUserId = access.userId, organizationId = orgId, objectType = "reconciliation_match",
                objectId = matchId.toString(), metadata = mapOf("reason" to clean),
            ),
        )
        return load(orgId, matchId)
    }

    @Transactional
    fun runAutomatic(orgId: UUID, statementAccountId: UUID, bookAccountId: UUID, from: LocalDate, to: LocalDate): RunView {
        val access = guard.require(orgId, Permission.RECONCILIATION_MATCH)
        if (from.isAfter(to) || ChronoUnit.DAYS.between(from, to) > 366) {
            throw ValidationException("Period must be ordered and at most 366 days", code = "INVALID_PERIOD")
        }
        val stmtAcc = accounts.findAccount(orgId, statementAccountId)
        val bookAcc = accounts.findAccount(orgId, bookAccountId)
        if (stmtAcc.sourceType == SourceType.INTERNAL_BOOKS || bookAcc.sourceType != SourceType.INTERNAL_BOOKS) {
            throw BusinessRuleException("Reconcile an external statement account against an INTERNAL_BOOKS account", "INVALID_MATCH_SIDE")
        }
        if (stmtAcc.currency != bookAcc.currency) throw BusinessRuleException("Accounts have different currencies", "CURRENCY_MISMATCH")
        // Serialize runs for the same account pair (released automatically at commit/rollback).
        jdbc.sql("SELECT pg_advisory_xact_lock(hashtextextended(:k, 0))")
            .param("k", "recon:$statementAccountId:$bookAccountId").query { _, _ -> 1 }.list()

        // Date window widened by the matching tolerance so items near the boundaries can still match.
        val slack = 7L
        val stmt = candidates(orgId, statementAccountId, from.minusDays(slack), to.plusDays(slack))
        val books = candidates(orgId, bookAccountId, from.minusDays(slack), to.plusDays(slack))
        if (stmt.size > maxItemsPerSide || books.size > maxItemsPerSide) {
            throw BusinessRuleException("Too many unreconciled items in the period (max $maxItemsPerSide per side); narrow the period", "PERIOD_TOO_LARGE")
        }
        val rejected = jdbc.sql(
            "SELECT statement_transaction_id, book_transaction_id FROM reconciliation_match WHERE organization_id = :org AND status = 'REJECTED'",
        ).param("org", orgId).query { rs, _ -> rs.getObject(1, UUID::class.java) to rs.getObject(2, UUID::class.java) }.list().toSet()
        val result = engine.match(stmt, books, rejected)
        val runId = UUID.randomUUID()
        jdbc.sql(
            """
            INSERT INTO reconciliation_run (id, organization_id, statement_account_id, book_account_id, period_from, period_to, status, started_by)
            VALUES (:id, :org, :s, :b, :f, :t, 'COMPLETED', :u)
            """.trimIndent(),
        ).param("id", runId).param("org", orgId).param("s", statementAccountId).param("b", bookAccountId)
            .param("f", Date.valueOf(from)).param("t", Date.valueOf(to)).param("u", access.userId).update()

        var autoConfirmed = 0
        var proposed = 0
        for (p in result.proposals) {
            val matchId = UUID.randomUUID()
            val inserted = jdbc.sql(
                """
                INSERT INTO reconciliation_match (id, organization_id, statement_transaction_id, book_transaction_id, level, confidence, status,
                                                  amount_difference_minor, date_difference_days, run_id, decided_at)
                VALUES (:id, :org, :s, :b, :lvl, :c, :st, :ad, :dd, :run, CASE WHEN :auto THEN now() END)
                ON CONFLICT DO NOTHING
                """.trimIndent(),
            ).param("id", matchId).param("org", orgId).param("s", p.statementId).param("b", p.bookId).param("lvl", p.level.name)
                .param("c", p.confidence).param("st", if (p.autoConfirm) "CONFIRMED" else "PROPOSED").param("ad", p.amountDifference)
                .param("dd", p.dateDifferenceDays).param("run", runId).param("auto", p.autoConfirm).update()
            if (inserted == 1) {
                if (p.autoConfirm) {
                    autoConfirmed++
                    events.publish(orgId, "reconciliation.match.confirmed", matchEvent(matchId, p.statementId, p.bookId, p.level.name, automatic = true))
                } else {
                    proposed++
                }
            }
        }
        val confirmedIds = result.proposals.filter { it.autoConfirm }.flatMap { listOf(it.statementId, it.bookId) }
        resolveExceptions(orgId, confirmedIds, access.userId, "Reconciled by automatic run $runId")
        var newExceptions = 0
        for (e in result.exceptions) {
            newExceptions += jdbc.sql(
                """
                INSERT INTO reconciliation_exception (id, organization_id, run_id, transaction_id, type, details, status)
                VALUES (:id, :org, :run, :t, :type, CAST(:d AS jsonb), 'OPEN') ON CONFLICT DO NOTHING
                """.trimIndent(),
            ).param("id", UUID.randomUUID()).param("org", orgId).param("run", runId).param("t", e.transactionId).param("type", e.type.name)
                .param("d", Json.write(e.details)).update()
        }
        val stats = mapOf(
            "statementItems" to stmt.size, "bookItems" to books.size, "autoConfirmed" to autoConfirmed,
            "proposed" to proposed, "newExceptions" to newExceptions, "exceptionsDetected" to result.exceptions.size,
        )
        jdbc.sql("UPDATE reconciliation_run SET stats = CAST(:s AS jsonb), completed_at = now() WHERE id = :id")
            .param("s", Json.write(stats)).param("id", runId).update()
        audit.record(
            AuditEntry(
                "reconciliation.run.completed", actorUserId = access.userId, organizationId = orgId, objectType = "reconciliation_run",
                objectId = runId.toString(), metadata = stats,
            ),
        )
        meters.counter("fincore.reconciliation.auto_confirmed").increment(autoConfirmed.toDouble())
        meters.counter("fincore.reconciliation.exceptions").increment(newExceptions.toDouble())
        return getRun(orgId, runId)
    }

    /** Unreconciled transactions of one account in a period (already-confirmed items are excluded). */
    private fun candidates(orgId: UUID, accountId: UUID, from: LocalDate, to: LocalDate): List<Candidate> = jdbc.sql(
        """
        SELECT t.id, t.booking_date, t.amount_minor, t.currency, t.external_ref, t.description FROM financial_transaction t
        WHERE t.organization_id = :org AND t.account_id = :acc AND t.booking_date BETWEEN :f AND :t
          AND NOT EXISTS (SELECT 1 FROM reconciliation_match m WHERE m.status = 'CONFIRMED'
                          AND (m.statement_transaction_id = t.id OR m.book_transaction_id = t.id))
        ORDER BY t.booking_date, t.id LIMIT :lim
        """.trimIndent(),
    ).param("org", orgId).param("acc", accountId).param("f", Date.valueOf(from)).param("t", Date.valueOf(to)).param("lim", maxItemsPerSide + 1)
        .query { rs, _ ->
            Candidate(rs.getObject(1, UUID::class.java), rs.getDate(2).toLocalDate(), rs.getLong(3), rs.getString(4), rs.getString(5), rs.getString(6))
        }.list()

    private fun resolveExceptions(orgId: UUID, txIds: List<UUID>, userId: UUID, note: String) {
        if (txIds.isEmpty()) return
        jdbc.sql(
            """
            UPDATE reconciliation_exception SET status = 'RESOLVED', resolved_at = now(), resolved_by = :u, resolution_note = :n
            WHERE organization_id = :org AND status = 'OPEN' AND transaction_id IN (:ids)
            """.trimIndent(),
        ).param("u", userId).param("n", note).param("org", orgId).param("ids", txIds).update()
    }

    @Transactional
    fun resolveException(orgId: UUID, exceptionId: UUID, note: String): ExceptionView {
        val access = guard.require(orgId, Permission.RECONCILIATION_MATCH)
        val clean = note.trim()
        if (clean.length < 5 || clean.length > 500) throw ValidationException("A resolution note of 5-500 characters is required", code = "REASON_REQUIRED")
        val n = jdbc.sql(
            """
            UPDATE reconciliation_exception SET status = 'RESOLVED', resolved_at = now(), resolved_by = :u, resolution_note = :n
            WHERE id = :id AND organization_id = :org AND status = 'OPEN'
            """.trimIndent(),
        ).param("u", access.userId).param("n", clean).param("id", exceptionId).param("org", orgId).update()
        if (n == 0) {
            getException(orgId, exceptionId)
            throw ConflictException("The exception is already resolved", "INVALID_EXCEPTION_STATE")
        }
        audit.record(
            AuditEntry(
                "reconciliation.exception.resolved", actorUserId = access.userId, organizationId = orgId,
                objectType = "reconciliation_exception", objectId = exceptionId.toString(),
            ),
        )
        return getException(orgId, exceptionId)
    }

    @Transactional(readOnly = true)
    fun listMatches(orgId: UUID, status: String?, level: String?, transactionId: UUID?, page: PageRequest): PageResponse<MatchView> {
        guard.require(orgId, Permission.RECONCILIATION_READ)
        val w = """WHERE organization_id = :org AND (CAST(:st AS text) IS NULL OR status = :st) AND (CAST(:lvl AS text) IS NULL OR level = :lvl)
                   AND (CAST(:tx AS uuid) IS NULL OR statement_transaction_id = :tx OR book_transaction_id = :tx)"""
        fun b(spec: JdbcClient.StatementSpec) = spec.param("org", orgId).param("st", status).param("lvl", level).param("tx", transactionId)
        val total = b(jdbc.sql("SELECT count(*) FROM reconciliation_match $w")).query(Long::class.java).single()
        val items = b(jdbc.sql("SELECT * FROM reconciliation_match $w ORDER BY created_at DESC, id LIMIT :l OFFSET :o"))
            .param("l", page.size).param("o", page.offset).query(::mapMatch).list()
        return PageResponse.of(items, page, total)
    }

    @Transactional(readOnly = true)
    fun listExceptions(orgId: UUID, status: String?, type: String?, page: PageRequest): PageResponse<ExceptionView> {
        guard.require(orgId, Permission.RECONCILIATION_READ)
        val w = "WHERE organization_id = :org AND (CAST(:st AS text) IS NULL OR status = :st) AND (CAST(:ty AS text) IS NULL OR type = :ty)"
        fun b(spec: JdbcClient.StatementSpec) = spec.param("org", orgId).param("st", status).param("ty", type)
        val total = b(jdbc.sql("SELECT count(*) FROM reconciliation_exception $w")).query(Long::class.java).single()
        val items = b(jdbc.sql("SELECT * FROM reconciliation_exception $w ORDER BY created_at DESC, id LIMIT :l OFFSET :o"))
            .param("l", page.size).param("o", page.offset).query(::mapException).list()
        return PageResponse.of(items, page, total)
    }

    @Transactional(readOnly = true)
    fun getMatch(orgId: UUID, id: UUID): MatchView {
        guard.require(orgId, Permission.RECONCILIATION_READ)
        return load(orgId, id)
    }

    @Transactional(readOnly = true)
    fun getRun(orgId: UUID, id: UUID): RunView {
        guard.require(orgId, Permission.RECONCILIATION_READ)
        return jdbc.sql("SELECT * FROM reconciliation_run WHERE id = :id AND organization_id = :org").param("id", id).param("org", orgId).query { rs, _ ->
            RunView(
                rs.getObject("id", UUID::class.java), rs.getObject("statement_account_id", UUID::class.java), rs.getObject("book_account_id", UUID::class.java),
                rs.getDate("period_from").toLocalDate(), rs.getDate("period_to").toLocalDate(), rs.getString("status"),
                Json.mapper.readValue(rs.getString("stats")), rs.getTimestamp("created_at").toInstant(),
            )
        }.optional().orElseThrow { NotFoundException("Reconciliation run not found") }
    }

    private fun getException(orgId: UUID, id: UUID): ExceptionView =
        jdbc.sql("SELECT * FROM reconciliation_exception WHERE id = :id AND organization_id = :org").param("id", id).param("org", orgId)
            .query(::mapException).optional().orElseThrow { NotFoundException("Reconciliation exception not found") }

    private fun load(orgId: UUID, id: UUID): MatchView =
        jdbc.sql("SELECT * FROM reconciliation_match WHERE id = :id AND organization_id = :org").param("id", id).param("org", orgId)
            .query(::mapMatch).optional().orElseThrow { NotFoundException("Match not found") }

    private fun mapMatch(rs: ResultSet, @Suppress("UNUSED_PARAMETER") n: Int) = MatchView(
        rs.getObject("id", UUID::class.java), rs.getObject("statement_transaction_id", UUID::class.java), rs.getObject("book_transaction_id", UUID::class.java),
        rs.getString("level"), rs.getInt("confidence"), rs.getString("status"), rs.getLong("amount_difference_minor"), rs.getInt("date_difference_days"),
        rs.getObject("run_id", UUID::class.java), rs.getObject("created_by", UUID::class.java), rs.getTimestamp("created_at").toInstant(), rs.getString("note"),
        rs.getObject("decided_by", UUID::class.java), rs.getTimestamp("decided_at")?.toInstant(), rs.getObject("reversed_by", UUID::class.java),
        rs.getTimestamp("reversed_at")?.toInstant(), rs.getString("reversal_reason"), rs.getLong("version"),
    )

    private fun mapException(rs: ResultSet, @Suppress("UNUSED_PARAMETER") n: Int) = ExceptionView(
        rs.getObject("id", UUID::class.java), rs.getObject("transaction_id", UUID::class.java), rs.getString("type"), rs.getString("status"),
        Json.mapper.readValue(rs.getString("details")), rs.getObject("run_id", UUID::class.java), rs.getTimestamp("created_at").toInstant(),
        rs.getTimestamp("resolved_at")?.toInstant(), rs.getObject("resolved_by", UUID::class.java), rs.getString("resolution_note"),
    )
}
