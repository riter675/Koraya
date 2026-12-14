package com.fincore.transactions.application

import com.fincore.audit.application.AuditEntry
import com.fincore.audit.application.AuditService
import com.fincore.authorization.AccessGuard
import com.fincore.authorization.Permission
import com.fincore.authorization.SpaceKind
import com.fincore.shared.paging.PageRequest
import com.fincore.shared.paging.PageResponse
import com.fincore.shared.domain.BusinessRuleException
import com.fincore.shared.domain.ConflictException
import com.fincore.shared.domain.CurrencyCodes
import com.fincore.shared.domain.NotFoundException
import com.fincore.shared.domain.ValidationException
import com.fincore.shared.infrastructure.Json
import org.springframework.dao.DuplicateKeyException
import org.springframework.jdbc.core.RowCallbackHandler
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import tools.jackson.module.kotlin.readValue
import java.io.Writer
import java.math.BigDecimal
import java.sql.Date
import java.sql.ResultSet
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

enum class Direction { CREDIT, DEBIT }
enum class ReconciliationFilter { RECONCILED, UNRECONCILED }

data class TransactionFilter(
    val from: LocalDate? = null, val to: LocalDate? = null,
    val minAmount: Long? = null, val maxAmount: Long? = null,
    val currency: String? = null, val accountId: UUID? = null, val sourceId: UUID? = null, val categoryId: UUID? = null,
    val uncategorized: Boolean = false, val type: String? = null, val direction: Direction? = null,
    val reference: String? = null, val q: String? = null, val importJobId: UUID? = null,
    val reconciliation: ReconciliationFilter? = null,
    /** null: every row; false: rows that count in totals; true: excluded rows only (ADR-0025). */
    val excluded: Boolean? = null,
    /** null: every row; true: cancelled declared operations only; false: everything else (D1). */
    val cancelled: Boolean? = null,
) {
    fun validate() {
        if (from != null && to != null && from.isAfter(to)) throw ValidationException("'from' must be before 'to'")
        if (minAmount != null && maxAmount != null && minAmount > maxAmount) throw ValidationException("'minAmount' must not exceed 'maxAmount'")
        if (currency != null && !CurrencyCodes.isValid(currency)) throw ValidationException("Invalid currency", code = "INVALID_CURRENCY")
        if ((q?.length ?: 0) > 100 || (reference?.length ?: 0) > 140 || (type?.length ?: 0) > 60) throw ValidationException("Search term too long")
    }
}

/** Where a transaction comes from (ADR-0025): a line of an imported file, or a declaration by the owner of a personal space. */
enum class TransactionOrigin { IMPORT, MANUAL }

/**
 * [importJobId] and [sourceRowNumber] are set for imported rows only. An [excluded] row stays visible with its history
 * but counts in no total. [correctsTransactionId] / [correctedByTransactionId] link a declared correction and the
 * imported row it replaces; [transferId] marks a leg of a transfer between two accounts of the same space.
 */
data class TransactionView(
    val id: UUID, val accountId: UUID, val accountName: String, val sourceType: String, val importJobId: UUID?, val sourceRowNumber: Int?,
    val externalRef: String?, val bookingDate: LocalDate, val valueDate: LocalDate?, val amountMinor: Long, val currency: String,
    val direction: Direction, val description: String, val transactionType: String?, val categoryId: UUID?, val categoryName: String?,
    val internalReference: String?, val reconciled: Boolean, val createdAt: Instant, val version: Long,
    val origin: TransactionOrigin = TransactionOrigin.IMPORT,
    val excluded: Boolean = false, val exclusionReason: String? = null,
    val correctsTransactionId: UUID? = null, val correctedByTransactionId: UUID? = null,
    val transferId: UUID? = null,
    /** Set when the owner cancelled this declared operation (D1): it is kept, excluded from every total, and frozen. */
    val cancelledAt: Instant? = null, val cancellationReason: String? = null,
)

data class CommentView(val id: UUID, val authorId: UUID, val body: String, val createdAt: Instant)
data class ChangeView(val field: String, val oldValue: String?, val newValue: String?, val reason: String?, val actorUserId: UUID, val changedAt: Instant)
data class TransactionDetail(val transaction: TransactionView, val originalData: Map<String, Any?>, val comments: List<CommentView>, val changes: List<ChangeView>)

data class CurrencySummary(val currency: String, val transactionCount: Long, val creditsMinor: Long, val debitsMinor: Long, val netFlowMinor: Long)
data class FlowSummary(
    /** Explicit: these are sums of IMPORTED, unverified flows, not an authoritative account balance. */
    val nature: String = "IMPORTED_FLOWS_NOT_A_VERIFIED_BALANCE",
    val byCurrency: List<CurrencySummary>,
)

data class CategoryView(val id: UUID, val name: String, val kind: String, val archived: Boolean = false, val version: Long = 0)

/** Outcome of archiving a category: how many transactions were moved to [reassignedTo] (0 when they keep it). */
data class CategoryArchiveResult(val reassignedTransactions: Int, val reassignedTo: UUID?)

/**
 * Transaction registry (TRX-001..003). Imported facts are immutable (DB trigger); only annotations
 * (category, internal reference, comments) change, each change being recorded with its author.
 */
@Service
class TransactionService(
    private val jdbc: JdbcClient,
    private val named: NamedParameterJdbcTemplate,
    private val guard: AccessGuard,
    private val audit: AuditService,
    dataSource: javax.sql.DataSource,
) {
    /** Dedicated template with a fetch size so exports stream through a server-side cursor. */
    private val streaming = NamedParameterJdbcTemplate(org.springframework.jdbc.core.JdbcTemplate(dataSource).apply { fetchSize = 1000 })

    private val select = """
        SELECT t.*, a.name AS account_name, s.type AS source_type, c.name AS category_name,
               EXISTS (SELECT 1 FROM reconciliation_match m WHERE m.status = 'CONFIRMED'
                       AND (m.statement_transaction_id = t.id OR m.book_transaction_id = t.id)) AS reconciled,
               (SELECT k.id FROM financial_transaction k WHERE k.corrects_transaction_id = t.id AND k.excluded_at IS NULL LIMIT 1) AS corrected_by,
               (SELECT x.id FROM transfer x WHERE x.outgoing_transaction_id = t.id OR x.incoming_transaction_id = t.id LIMIT 1) AS transfer_id
        FROM financial_transaction t
        JOIN financial_account a ON a.id = t.account_id
        JOIN financial_source s ON s.id = a.source_id
        LEFT JOIN transaction_category c ON c.id = t.category_id
    """.trimIndent()

    private fun where(orgId: UUID, f: TransactionFilter): Pair<String, MapSqlParameterSource> {
        val p = MapSqlParameterSource("org", orgId)
        val clauses = mutableListOf("t.organization_id = :org")
        f.from?.let { clauses += "t.booking_date >= :from"; p.addValue("from", Date.valueOf(it)) }
        f.to?.let { clauses += "t.booking_date <= :to"; p.addValue("to", Date.valueOf(it)) }
        f.minAmount?.let { clauses += "t.amount_minor >= :minA"; p.addValue("minA", it) }
        f.maxAmount?.let { clauses += "t.amount_minor <= :maxA"; p.addValue("maxA", it) }
        f.currency?.let { clauses += "t.currency = :cur"; p.addValue("cur", it) }
        f.accountId?.let { clauses += "t.account_id = :acc"; p.addValue("acc", it) }
        f.sourceId?.let { clauses += "a.source_id = :src"; p.addValue("src", it) }
        f.categoryId?.let { clauses += "t.category_id = :cat"; p.addValue("cat", it) }
        if (f.uncategorized) clauses += "t.category_id IS NULL"
        f.type?.let { clauses += "t.transaction_type = :type"; p.addValue("type", it) }
        f.direction?.let { clauses += if (it == Direction.CREDIT) "t.amount_minor > 0" else "t.amount_minor < 0" }
        f.reference?.let { clauses += "(t.external_ref = :ref OR t.internal_reference = :ref)"; p.addValue("ref", it) }
        f.importJobId?.let { clauses += "t.import_job_id = :job"; p.addValue("job", it) }
        f.q?.takeIf { it.isNotBlank() }?.let {
            // Parameterized ILIKE with escaped wildcards, through a tenant-bound function so the trigram index is
            // usable under row-level security (V10, ADR-0017). Requires the tenant context set by AccessGuard.
            clauses += "t.id IN (SELECT transaction_ids_matching(:q))"
            p.addValue("q", "%" + it.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%")
        }
        f.excluded?.let { clauses += if (it) "t.excluded_at IS NOT NULL" else "t.excluded_at IS NULL" }
        f.cancelled?.let { clauses += if (it) "t.cancelled_at IS NOT NULL" else "t.cancelled_at IS NULL" }
        f.reconciliation?.let {
            val exists = "EXISTS (SELECT 1 FROM reconciliation_match m WHERE m.status = 'CONFIRMED' AND (m.statement_transaction_id = t.id OR m.book_transaction_id = t.id))"
            clauses += if (it == ReconciliationFilter.RECONCILED) exists else "NOT $exists"
        }
        return "WHERE " + clauses.joinToString(" AND ") to p
    }

    @Transactional(readOnly = true)
    fun list(orgId: UUID, f: TransactionFilter, page: PageRequest): PageResponse<TransactionView> {
        guard.require(orgId, Permission.TRANSACTION_READ)
        f.validate()
        val (w, p) = where(orgId, f)
        val total = named.queryForObject("SELECT count(*) FROM financial_transaction t JOIN financial_account a ON a.id = t.account_id $w", p, Long::class.java)!!
        p.addValue("limit", page.size).addValue("offset", page.offset)
        val items = named.query("$select $w ORDER BY t.booking_date DESC, t.id LIMIT :limit OFFSET :offset", p) { rs, _ -> map(rs) }
        return PageResponse.of(items, page, total)
    }

    @Transactional(readOnly = true)
    fun detail(orgId: UUID, id: UUID): TransactionDetail {
        guard.require(orgId, Permission.TRANSACTION_READ)
        val tx = load(orgId, id)
        val original = jdbc.sql("SELECT original_data::text FROM financial_transaction WHERE id = :id").param("id", id).query(String::class.java).single()
        val comments = jdbc.sql("SELECT id, author_id, body, created_at FROM transaction_comment WHERE transaction_id = :id AND organization_id = :org ORDER BY created_at LIMIT 500")
            .param("id", id).param("org", orgId)
            .query { rs, _ -> CommentView(rs.getObject(1, UUID::class.java), rs.getObject(2, UUID::class.java), rs.getString(3), rs.getTimestamp(4).toInstant()) }.list()
        val changes = jdbc.sql("SELECT field, old_value, new_value, reason, actor_user_id, changed_at FROM transaction_change WHERE transaction_id = :id AND organization_id = :org ORDER BY changed_at, id LIMIT 500")
            .param("id", id).param("org", orgId)
            .query { rs, _ -> ChangeView(rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4), rs.getObject(5, UUID::class.java), rs.getTimestamp(6).toInstant()) }.list()
        return TransactionDetail(tx, Json.mapper.readValue(original!!), comments, changes)
    }

    /** Optimistic concurrency via [expectedVersion]; each change is recorded with author and reason. */
    @Transactional
    fun categorize(orgId: UUID, id: UUID, categoryId: UUID?, reason: String?, expectedVersion: Long?): TransactionView {
        val access = guard.require(orgId, Permission.TRANSACTION_ANNOTATE)
        val current = load(orgId, id)
        val target = categoryId?.let {
            jdbc.sql("SELECT name, kind FROM transaction_category WHERE id = :c AND organization_id = :org AND archived_at IS NULL")
                .param("c", it).param("org", orgId).query { rs, _ -> rs.getString(1) to rs.getString(2) }.optional()
                .orElseThrow { NotFoundException("Category not found") }
        }
        val newName = target?.first
        if (current.categoryId == categoryId) return current
        if (target != null && access.kind == SpaceKind.PERSONAL) checkCategoryKind(target.second, current.amountMinor)
        updateAnnotation(orgId, id, "category_id", categoryId, expectedVersion ?: current.version)
        recordChange(orgId, id, access.userId, "category", current.categoryName, newName, reason)
        return load(orgId, id)
    }

    @Transactional
    fun setInternalReference(orgId: UUID, id: UUID, reference: String?, reason: String?, expectedVersion: Long?): TransactionView {
        val access = guard.require(orgId, Permission.TRANSACTION_ANNOTATE)
        val clean = reference?.trim()?.takeIf { it.isNotEmpty() }
        if ((clean?.length ?: 0) > 140) throw ValidationException("Reference exceeds 140 characters")
        val current = load(orgId, id)
        if (current.internalReference == clean) return current
        updateAnnotation(orgId, id, "internal_reference", clean, expectedVersion ?: current.version)
        recordChange(orgId, id, access.userId, "internalReference", current.internalReference, clean, reason)
        return load(orgId, id)
    }

    /** Rows of a category, still alive (not cancelled), whose direction [kind] would not allow. */
    private fun mismatchedRows(orgId: UUID, categoryId: UUID, kind: String): Long =
        jdbc.sql("SELECT count(*) FROM financial_transaction WHERE organization_id = :org AND category_id = :c AND cancelled_at IS NULL AND $MISMATCH")
            .param("org", orgId).param("c", categoryId).param("kind", kind).query(Long::class.java).single()

    private fun updateAnnotation(orgId: UUID, id: UUID, column: String, value: Any?, version: Long) {
        require(column in setOf("category_id", "internal_reference"))
        val cancelled = jdbc.sql("SELECT cancelled_at IS NOT NULL FROM financial_transaction WHERE id = :id AND organization_id = :org")
            .param("id", id).param("org", orgId).query(Boolean::class.java).optional().orElse(false)
        if (cancelled) throw ConflictException("A cancelled operation never changes", "CANCELLED")
        val n = jdbc.sql("UPDATE financial_transaction SET $column = :v, updated_at = now(), version = version + 1 WHERE id = :id AND organization_id = :org AND version = :ver")
            .param("v", value).param("id", id).param("org", orgId).param("ver", version).update()
        if (n == 0) throw ConflictException("The transaction was modified concurrently. Reload and retry.", "CONCURRENT_MODIFICATION")
    }

    private fun recordChange(orgId: UUID, id: UUID, actor: UUID, field: String, old: String?, new: String?, reason: String?) {
        if ((reason?.length ?: 0) > 500) throw ValidationException("Reason exceeds 500 characters")
        jdbc.sql("INSERT INTO transaction_change (organization_id, transaction_id, actor_user_id, field, old_value, new_value, reason) VALUES (:org, :id, :a, :f, :o, :n, :r)")
            .param("org", orgId).param("id", id).param("a", actor).param("f", field).param("o", old?.take(200)).param("n", new?.take(200)).param("r", reason).update()
        audit.record(AuditEntry("transaction.annotated", actorUserId = actor, organizationId = orgId, objectType = "transaction", objectId = id.toString(),
            metadata = mapOf("field" to field, "from" to old, "to" to new)))
    }

    @Transactional
    fun addComment(orgId: UUID, id: UUID, body: String): CommentView {
        val access = guard.require(orgId, Permission.TRANSACTION_ANNOTATE)
        load(orgId, id)
        val text = body.trim()
        if (text.isEmpty() || text.length > 2000) throw ValidationException("Comment must be 1-2000 characters")
        val cid = UUID.randomUUID()
        jdbc.sql("INSERT INTO transaction_comment (id, organization_id, transaction_id, author_id, body) VALUES (:id, :org, :t, :a, :b)")
            .param("id", cid).param("org", orgId).param("t", id).param("a", access.userId).param("b", text).update()
        audit.record(AuditEntry("transaction.commented", actorUserId = access.userId, organizationId = orgId, objectType = "transaction", objectId = id.toString()))
        return CommentView(cid, access.userId, text, Instant.now())
    }

    /** Flows of the rows that count: excluded rows never enter a total (ADR-0025), whatever the filter says. */
    @Transactional(readOnly = true)
    fun summary(orgId: UUID, f: TransactionFilter): FlowSummary {
        guard.require(orgId, Permission.TRANSACTION_READ)
        f.validate()
        val (w, p) = where(orgId, f.copy(excluded = false))
        val rows = named.query(
            """
            SELECT t.currency, count(*) AS n,
                   coalesce(sum(t.amount_minor) FILTER (WHERE t.amount_minor > 0), 0) AS credits,
                   coalesce(sum(t.amount_minor) FILTER (WHERE t.amount_minor < 0), 0) AS debits,
                   coalesce(sum(t.amount_minor), 0) AS net
            FROM financial_transaction t JOIN financial_account a ON a.id = t.account_id $w
            GROUP BY t.currency ORDER BY t.currency
            """.trimIndent(), p,
        ) { rs, _ ->
            // SUM(bigint) is NUMERIC in PostgreSQL: converted exactly, never through floating point.
            CurrencySummary(rs.getString(1), rs.getLong(2), exact(rs.getBigDecimal(3)), exact(rs.getBigDecimal(4)), exact(rs.getBigDecimal(5)))
        }
        return FlowSummary(byCurrency = rows)
    }

    private fun exact(v: BigDecimal): Long = try { v.longValueExact() } catch (e: ArithmeticException) {
        throw BusinessRuleException("Aggregate exceeds the supported range", "AGGREGATE_OVERFLOW")
    }

    /**
     * Streams a CSV export (bounded) with spreadsheet formula-injection protection. [openWriter] is
     * only invoked after authorization, validation and the size check, so those failures are still
     * reported as Problem Details rather than a truncated file.
     */
    @Transactional
    fun export(orgId: UUID, f: TransactionFilter, maxRows: Int = 100_000, openWriter: () -> Writer) {
        val access = guard.require(orgId, Permission.TRANSACTION_EXPORT)
        f.validate()
        val (w, p) = where(orgId, f)
        val total = named.queryForObject("SELECT count(*) FROM financial_transaction t JOIN financial_account a ON a.id = t.account_id $w", p, Long::class.java)!!
        if (total > maxRows) throw BusinessRuleException("Export limited to $maxRows rows ($total matched); narrow the filters", "EXPORT_TOO_LARGE")
        audit.record(AuditEntry("transaction.exported", actorUserId = access.userId, organizationId = orgId, objectType = "transaction",
            metadata = mapOf("rows" to total, "from" to f.from?.toString(), "to" to f.to?.toString(), "accountId" to f.accountId?.toString())))
        val out = openWriter()
        out.write("id,booking_date,value_date,account,external_ref,internal_reference,description,type,currency,amount_minor,amount,category,reconciled,origin,excluded\n")
        streaming.query("$select $w ORDER BY t.booking_date, t.id", p, RowCallbackHandler { rs ->
            val t = map(rs)
            out.write(listOf(t.id.toString(), t.bookingDate.toString(), t.valueDate?.toString() ?: "", csv(t.accountName), csv(t.externalRef),
                csv(t.internalReference), csv(t.description), csv(t.transactionType), t.currency, t.amountMinor.toString(),
                BigDecimal.valueOf(t.amountMinor, CurrencyCodes.minorDigits(t.currency)).toPlainString(), csv(t.categoryName), t.reconciled.toString(),
                t.origin.name, t.excluded.toString(),
            ).joinToString(",") + "\n")
        })
        out.flush()
    }

    private fun csv(v: String?): String {
        if (v == null) return ""
        // Neutralize spreadsheet formulas (CWE-1236) then quote.
        val safe = if (v.isNotEmpty() && v[0] in "=+-@\t\r") "'$v" else v
        return "\"" + safe.replace("\"", "\"\"") + "\""
    }

    // ---------------- categories ----------------

    private val CATEGORY_SELECT = "SELECT id, name, kind, archived_at, version FROM transaction_category"

    @Transactional
    fun createCategory(orgId: UUID, name: String, kind: String): CategoryView {
        val access = guard.require(orgId, Permission.CATEGORY_MANAGE)
        val clean = name.trim()
        if (clean.isEmpty() || clean.length > 80) throw ValidationException("name must be 1-80 characters")
        if (kind !in setOf("INCOME", "EXPENSE", "ANY")) throw ValidationException("kind must be INCOME, EXPENSE or ANY")
        val id = UUID.randomUUID()
        try {
            jdbc.sql("INSERT INTO transaction_category (id, organization_id, name, kind) VALUES (:id, :org, :n, :k)")
                .param("id", id).param("org", orgId).param("n", clean).param("k", kind).update()
        } catch (e: DuplicateKeyException) {
            throw ConflictException("A category with this name already exists", "DUPLICATE_NAME")
        }
        audit.record(AuditEntry("category.created", actorUserId = access.userId, organizationId = orgId, objectType = "category", objectId = id.toString()))
        return CategoryView(id, clean, kind)
    }

    @Transactional(readOnly = true)
    fun categories(orgId: UUID, includeArchived: Boolean = false): List<CategoryView> {
        guard.require(orgId, Permission.TRANSACTION_READ)
        val filter = if (includeArchived) "" else " AND archived_at IS NULL"
        return jdbc.sql("$CATEGORY_SELECT WHERE organization_id = :org$filter ORDER BY archived_at NULLS FIRST, name LIMIT 1000")
            .param("org", orgId).query { rs, _ -> mapCategory(rs) }.list()
    }

    @Transactional(readOnly = true)
    fun category(orgId: UUID, id: UUID): CategoryView {
        guard.require(orgId, Permission.TRANSACTION_READ)
        return loadCategory(orgId, id)
    }

    /**
     * Renames a category or changes its kind. Becoming INCOME is refused while expenses or budgets use it (they only
     * accept expense categories): CATEGORY_IN_USE.
     */
    @Transactional
    fun updateCategory(orgId: UUID, id: UUID, expectedVersion: Long, name: String?, kind: String?): CategoryView {
        val access = guard.require(orgId, Permission.CATEGORY_MANAGE)
        val before = loadCategory(orgId, id)
        if (before.archived) throw ConflictException("An archived category cannot be edited; restore it first", "ARCHIVED")
        val newName = name?.trim()?.also { if (it.isEmpty() || it.length > 80) throw ValidationException("name must be 1-80 characters") } ?: before.name
        val newKind = kind ?: before.kind
        if (newKind !in setOf("INCOME", "EXPENSE", "ANY")) throw ValidationException("kind must be INCOME, EXPENSE or ANY")
        if (newName == before.name && newKind == before.kind) return before
        if (newKind != before.kind && access.kind == SpaceKind.PERSONAL) {
            val mismatched = mismatchedRows(orgId, id, newKind)
            if (mismatched > 0) {
                throw BusinessRuleException("$mismatched operation(s) of this category go the other way; recategorize them first", "CATEGORY_KIND_MISMATCH")
            }
        }
        if (newKind == "INCOME" && before.kind != "INCOME") {
            val usage = expenseUsage(orgId, id, openOnly = false)
            if (usage.expenses + usage.budgets > 0) {
                throw ConflictException("${usage.expenses} expense(s) and ${usage.budgets} budget(s) use this category as an expense category", "CATEGORY_IN_USE")
            }
        }
        val n = try {
            jdbc.sql("UPDATE transaction_category SET name = :n, kind = :k, updated_at = now(), version = version + 1 WHERE id = :id AND organization_id = :org AND version = :v AND archived_at IS NULL")
                .param("n", newName).param("k", newKind).param("id", id).param("org", orgId).param("v", expectedVersion).update()
        } catch (e: DuplicateKeyException) {
            throw ConflictException("A category with this name already exists", "DUPLICATE_NAME")
        }
        if (n == 0) throw ConflictException("The category was modified concurrently. Reload and retry.", "CONCURRENT_MODIFICATION")
        audit.record(AuditEntry("category.updated", actorUserId = access.userId, organizationId = orgId, objectType = "category", objectId = id.toString(),
            metadata = mapOf("nameFrom" to before.name, "nameTo" to newName, "kindFrom" to before.kind, "kindTo" to newKind)))
        return loadCategory(orgId, id)
    }

    /**
     * Archives a category: it can no longer be chosen. Transactions keep it (history and reports unchanged) unless
     * [reassignTo] names another active category: each moved transaction then gets its own change entry, like a manual
     * recategorization. Refused while draft or submitted expenses, or active budgets, still use it (CATEGORY_IN_USE):
     * approved and paid expenses keep their category.
     */
    @Transactional
    fun archiveCategory(orgId: UUID, id: UUID, reassignTo: UUID?, reason: String?): CategoryArchiveResult {
        val access = guard.require(orgId, Permission.CATEGORY_MANAGE)
        if ((reason?.length ?: 0) > 500) throw ValidationException("Reason exceeds 500 characters")
        val from = jdbc.sql("$CATEGORY_SELECT WHERE id = :id AND organization_id = :org AND archived_at IS NULL FOR UPDATE")
            .param("id", id).param("org", orgId).query { rs, _ -> mapCategory(rs) }.optional().orElseThrow { NotFoundException("Category not found") }
        if (reassignTo == id) throw ValidationException("A category cannot be reassigned to itself", code = "INVALID_CATEGORY")
        val to = reassignTo?.let {
            jdbc.sql("$CATEGORY_SELECT WHERE id = :id AND organization_id = :org AND archived_at IS NULL")
                .param("id", it).param("org", orgId).query { rs, _ -> mapCategory(rs) }.optional()
                .orElseThrow { ValidationException("Replacement category not found", code = "INVALID_CATEGORY") }
        }
        val usage = expenseUsage(orgId, id, openOnly = true)
        if (usage.expenses + usage.budgets > 0) {
            throw ConflictException("${usage.expenses} open expense(s) and ${usage.budgets} active budget(s) use this category", "CATEGORY_IN_USE")
        }
        if (to != null && access.kind == SpaceKind.PERSONAL) {
            val mismatched = jdbc.sql("SELECT count(*) FROM financial_transaction WHERE organization_id = :org AND category_id = :from AND cancelled_at IS NULL AND $MISMATCH")
                .param("org", orgId).param("from", id).param("kind", to.kind).query(Long::class.java).single()
            if (mismatched > 0) {
                throw BusinessRuleException("$mismatched operation(s) go the other way than « ${to.name} »", "CATEGORY_KIND_MISMATCH")
            }
        }
        val moved = if (to == null) 0 else jdbc.sql(
            """
            WITH moved AS (
                UPDATE financial_transaction SET category_id = :to, updated_at = now(), version = version + 1
                WHERE organization_id = :org AND category_id = :from AND cancelled_at IS NULL RETURNING id
            )
            INSERT INTO transaction_change (organization_id, transaction_id, actor_user_id, field, old_value, new_value, reason)
            SELECT :org, id, :actor, 'category', :fromName, :toName, :reason FROM moved
            """.trimIndent(),
        ).param("to", to.id).param("org", orgId).param("from", id).param("actor", access.userId)
            .param("fromName", from.name.take(200)).param("toName", to.name.take(200))
            .param("reason", reason ?: "Catégorie « ${from.name.take(80)} » archivée").update()
        jdbc.sql("UPDATE transaction_category SET archived_at = now(), updated_at = now(), version = version + 1 WHERE id = :id AND organization_id = :org")
            .param("id", id).param("org", orgId).update()
        audit.record(AuditEntry("category.archived", actorUserId = access.userId, organizationId = orgId, objectType = "category", objectId = id.toString(),
            metadata = mapOf("reassignedTo" to to?.id?.toString(), "reassignedTransactions" to moved, "reason" to reason)))
        return CategoryArchiveResult(moved, to?.id)
    }

    @Transactional
    fun restoreCategory(orgId: UUID, id: UUID): CategoryView {
        val access = guard.require(orgId, Permission.CATEGORY_MANAGE)
        val n = try {
            jdbc.sql("UPDATE transaction_category SET archived_at = NULL, updated_at = now(), version = version + 1 WHERE id = :id AND organization_id = :org AND archived_at IS NOT NULL")
                .param("id", id).param("org", orgId).update()
        } catch (e: DuplicateKeyException) {
            throw ConflictException("An active category already uses this name; rename it first", "DUPLICATE_NAME")
        }
        if (n == 0) throw NotFoundException("Archived category not found")
        audit.record(AuditEntry("category.restored", actorUserId = access.userId, organizationId = orgId, objectType = "category", objectId = id.toString()))
        return loadCategory(orgId, id)
    }

    private data class CategoryUsage(val expenses: Long, val budgets: Long)

    /** Expenses and budgets on a category; [openOnly]: draft/submitted expenses and active budgets only. */
    private fun expenseUsage(orgId: UUID, id: UUID, openOnly: Boolean): CategoryUsage {
        val expenseFilter = if (openOnly) " AND status IN ('DRAFT', 'SUBMITTED')" else ""
        val budgetFilter = if (openOnly) " AND archived_at IS NULL" else ""
        return jdbc.sql(
            """
            SELECT (SELECT count(*) FROM expense WHERE organization_id = :org AND category_id = :id$expenseFilter),
                   (SELECT count(*) FROM budget WHERE organization_id = :org AND category_id = :id$budgetFilter)
            """.trimIndent(),
        ).param("org", orgId).param("id", id).query { rs, _ -> CategoryUsage(rs.getLong(1), rs.getLong(2)) }.single()
    }

    private fun loadCategory(orgId: UUID, id: UUID): CategoryView = jdbc.sql("$CATEGORY_SELECT WHERE id = :id AND organization_id = :org")
        .param("id", id).param("org", orgId).query { rs, _ -> mapCategory(rs) }.optional().orElseThrow { NotFoundException("Category not found") }

    private fun mapCategory(rs: ResultSet) = CategoryView(rs.getObject("id", UUID::class.java), rs.getString("name"), rs.getString("kind"),
        rs.getTimestamp("archived_at") != null, rs.getLong("version"))

    /** One transaction, for modules that act on it after their own permission check (personal space). */
    @Transactional(readOnly = true)
    fun get(orgId: UUID, id: UUID): TransactionView {
        guard.require(orgId, Permission.TRANSACTION_READ)
        return load(orgId, id)
    }

    private fun load(orgId: UUID, id: UUID): TransactionView =
        named.query("$select WHERE t.id = :id AND t.organization_id = :org", MapSqlParameterSource("id", id).addValue("org", orgId)) { rs, _ -> map(rs) }
            .firstOrNull() ?: throw NotFoundException("Transaction not found")

    private fun map(rs: ResultSet): TransactionView {
        val amount = rs.getLong("amount_minor")
        return TransactionView(
            rs.getObject("id", UUID::class.java), rs.getObject("account_id", UUID::class.java), rs.getString("account_name"), rs.getString("source_type"),
            rs.getObject("import_job_id", UUID::class.java), rs.getObject("source_row_number") as Int?, rs.getString("external_ref"),
            rs.getDate("booking_date").toLocalDate(), rs.getDate("value_date")?.toLocalDate(), amount, rs.getString("currency"),
            if (amount > 0) Direction.CREDIT else Direction.DEBIT, rs.getString("description"), rs.getString("transaction_type"),
            rs.getObject("category_id", UUID::class.java), rs.getString("category_name"), rs.getString("internal_reference"),
            rs.getBoolean("reconciled"), rs.getTimestamp("created_at").toInstant(), rs.getLong("version"),
            TransactionOrigin.valueOf(rs.getString("origin")), rs.getTimestamp("excluded_at") != null, rs.getString("exclusion_reason"),
            rs.getObject("corrects_transaction_id", UUID::class.java), rs.getObject("corrected_by", UUID::class.java),
            rs.getObject("transfer_id", UUID::class.java),
            rs.getTimestamp("cancelled_at")?.toInstant(), rs.getString("cancellation_reason"),
        )
    }

    companion object {
        /** SQL: the row's direction contradicts the category kind bound as :kind (INCOME = money in, EXPENSE = money out). */
        private const val MISMATCH = "((:kind = 'INCOME' AND amount_minor < 0) OR (:kind = 'EXPENSE' AND amount_minor > 0))"

        /**
         * Personal spaces (P1 review R3): an INCOME category holds money in, an EXPENSE category money out, ANY holds
         * both. Without this, totals per category would mix the two directions and say nothing true.
         */
        fun checkCategoryKind(kind: String, amountMinor: Long) {
            val fits = when (kind) { "INCOME" -> amountMinor > 0; "EXPENSE" -> amountMinor < 0; else -> true }
            if (!fits) {
                throw BusinessRuleException(
                    if (kind == "INCOME") "An income category holds money in only" else "An expense category holds money out only",
                    "CATEGORY_KIND_MISMATCH",
                )
            }
        }
    }
}
