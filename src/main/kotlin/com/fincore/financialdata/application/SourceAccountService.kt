package com.fincore.financialdata.application

import com.fincore.shared.events.ProductEvents
import com.fincore.shared.events.ProductEvent
import com.fincore.audit.application.AuditEntry
import com.fincore.audit.application.AuditService
import com.fincore.authorization.AccessGuard
import com.fincore.authorization.Permission
import com.fincore.shared.domain.ConflictException
import com.fincore.shared.domain.CurrencyCodes
import com.fincore.shared.domain.NotFoundException
import com.fincore.shared.domain.ValidationException
import org.springframework.dao.DuplicateKeyException
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.sql.ResultSet
import java.time.Instant
import java.util.UUID

/** CASH: money held in hand or at home; it exists in declarations only, no statement ever covers it. */
enum class SourceType { BANK, MOBILE_MONEY, PAYMENT_PROVIDER, INTERNAL_BOOKS, CASH, OTHER }

data class SourceView(
    val id: UUID, val name: String, val type: SourceType, val createdAt: Instant,
    val archived: Boolean = false, val version: Long = 0,
)
data class AccountView(
    val id: UUID, val sourceId: UUID, val sourceType: SourceType, val name: String, val currency: String,
    val identifierLast4: String?, val createdAt: Instant, val archived: Boolean = false, val version: Long = 0,
)

/** Account as seen by other modules (imports, reconciliation). */
data class AccountRef(val id: UUID, val organizationId: UUID, val currency: String, val sourceType: SourceType)

/**
 * Sources and accounts. What they ARE never changes after creation (a source's type decides how reconciliation reads
 * it, an account's currency is the currency of every transaction imported into it): only names and the displayed
 * identifier can be edited. Removal is an archive that keeps every imported transaction; it is refused while it would
 * leave something dangling (active accounts under a source, an import still running on an account).
 */
@Service
class SourceAccountService(private val jdbc: JdbcClient, private val guard: AccessGuard, private val audit: AuditService, private val product: ProductEvents) {

    @Transactional
    fun createSource(orgId: UUID, name: String, type: SourceType): SourceView {
        val access = guard.require(orgId, Permission.SOURCE_MANAGE)
        val clean = validName(name)
        val id = UUID.randomUUID()
        try {
            jdbc.sql("INSERT INTO financial_source (id, organization_id, name, type, created_by) VALUES (:id, :org, :n, :t, :u)")
                .param("id", id).param("org", orgId).param("n", clean).param("t", type.name).param("u", access.userId).update()
        } catch (e: DuplicateKeyException) {
            throw ConflictException("A source with this name already exists", "DUPLICATE_NAME")
        }
        audit.record(AuditEntry("financial_source.created", actorUserId = access.userId, organizationId = orgId, objectType = "financial_source",
            objectId = id.toString(), metadata = mapOf("type" to type.name)))
        return loadSource(orgId, id)
    }

    @Transactional(readOnly = true)
    fun listSources(orgId: UUID, includeArchived: Boolean = false): List<SourceView> {
        guard.require(orgId, Permission.SOURCE_READ)
        val filter = if (includeArchived) "" else " AND archived_at IS NULL"
        return jdbc.sql("$SOURCE_SELECT WHERE organization_id = :org$filter ORDER BY archived_at NULLS FIRST, name LIMIT 500")
            .param("org", orgId).query { rs, _ -> mapSource(rs) }.list()
    }

    @Transactional(readOnly = true)
    fun getSource(orgId: UUID, id: UUID): SourceView {
        guard.require(orgId, Permission.SOURCE_READ)
        return loadSource(orgId, id)
    }

    @Transactional
    fun renameSource(orgId: UUID, id: UUID, expectedVersion: Long, name: String): SourceView {
        val access = guard.require(orgId, Permission.SOURCE_MANAGE)
        val clean = validName(name)
        val before = loadSource(orgId, id)
        if (before.archived) throw ConflictException("An archived source cannot be edited; restore it first", "ARCHIVED")
        if (before.name == clean) return before
        val n = try {
            jdbc.sql("UPDATE financial_source SET name = :n, updated_at = now(), version = version + 1 WHERE id = :id AND organization_id = :org AND version = :v AND archived_at IS NULL")
                .param("n", clean).param("id", id).param("org", orgId).param("v", expectedVersion).update()
        } catch (e: DuplicateKeyException) {
            throw ConflictException("A source with this name already exists", "DUPLICATE_NAME")
        }
        if (n == 0) throw concurrent()
        audit.record(AuditEntry("financial_source.renamed", actorUserId = access.userId, organizationId = orgId, objectType = "financial_source",
            objectId = id.toString(), metadata = mapOf("from" to before.name, "to" to clean)))
        return loadSource(orgId, id)
    }

    @Transactional
    fun archiveSource(orgId: UUID, id: UUID) {
        val access = guard.require(orgId, Permission.SOURCE_MANAGE)
        lockSource(orgId, id)
        val activeAccounts = jdbc.sql("SELECT count(*) FROM financial_account WHERE organization_id = :org AND source_id = :id AND archived_at IS NULL")
            .param("org", orgId).param("id", id).query(Long::class.java).single()
        if (activeAccounts > 0) {
            throw ConflictException("Archive the $activeAccounts active account(s) of this source first", "SOURCE_HAS_ACCOUNTS")
        }
        val n = jdbc.sql("UPDATE financial_source SET archived_at = now(), updated_at = now(), version = version + 1 WHERE id = :id AND organization_id = :org AND archived_at IS NULL")
            .param("id", id).param("org", orgId).update()
        if (n == 0) throw NotFoundException("Financial source not found")
        audit.record(AuditEntry("financial_source.archived", actorUserId = access.userId, organizationId = orgId, objectType = "financial_source", objectId = id.toString()))
    }

    @Transactional
    fun restoreSource(orgId: UUID, id: UUID): SourceView {
        val access = guard.require(orgId, Permission.SOURCE_MANAGE)
        val n = try {
            jdbc.sql("UPDATE financial_source SET archived_at = NULL, updated_at = now(), version = version + 1 WHERE id = :id AND organization_id = :org AND archived_at IS NOT NULL")
                .param("id", id).param("org", orgId).update()
        } catch (e: DuplicateKeyException) {
            throw ConflictException("An active source already uses this name; rename it first", "DUPLICATE_NAME")
        }
        if (n == 0) throw NotFoundException("Archived financial source not found")
        audit.record(AuditEntry("financial_source.restored", actorUserId = access.userId, organizationId = orgId, objectType = "financial_source", objectId = id.toString()))
        return loadSource(orgId, id)
    }

    @Transactional
    fun createAccount(orgId: UUID, sourceId: UUID, name: String, currency: String, identifier: String?): AccountView {
        val access = guard.require(orgId, Permission.SOURCE_MANAGE)
        val clean = validName(name)
        val cur = CurrencyCodes.requireValid(currency.uppercase())
        val sourceType = jdbc.sql("SELECT type FROM financial_source WHERE id = :s AND organization_id = :org AND archived_at IS NULL")
            .param("s", sourceId).param("org", orgId).query(String::class.java).optional().orElseThrow { NotFoundException("Financial source not found") }
        val id = UUID.randomUUID()
        try {
            jdbc.sql(
                "INSERT INTO financial_account (id, organization_id, source_id, name, currency, identifier_last4, created_by) VALUES (:id, :org, :s, :n, :c, :l4, :u)",
            ).param("id", id).param("org", orgId).param("s", sourceId).param("n", clean).param("c", cur).param("l4", last4(identifier)).param("u", access.userId).update()
        } catch (e: DuplicateKeyException) {
            throw ConflictException("An account with this name already exists in the source", "DUPLICATE_NAME")
        }
        audit.record(AuditEntry("financial_account.created", actorUserId = access.userId, organizationId = orgId, objectType = "financial_account",
            objectId = id.toString(), metadata = mapOf("currency" to cur, "sourceId" to sourceId.toString())))
        product.record(ProductEvent.ACCOUNT_ADDED, orgId, access.userId, mapOf("source_type" to sourceType))
        return loadAccount(orgId, id)
    }

    @Transactional(readOnly = true)
    fun listAccounts(orgId: UUID, includeArchived: Boolean = false): List<AccountView> {
        guard.require(orgId, Permission.SOURCE_READ)
        val filter = if (includeArchived) "" else " AND a.archived_at IS NULL"
        return jdbc.sql("$ACCOUNT_SELECT WHERE a.organization_id = :org$filter ORDER BY a.archived_at NULLS FIRST, a.name LIMIT 1000")
            .param("org", orgId).query { rs, _ -> mapAccount(rs) }.list()
    }

    @Transactional(readOnly = true)
    fun getAccount(orgId: UUID, id: UUID): AccountView {
        guard.require(orgId, Permission.SOURCE_READ)
        return loadAccount(orgId, id)
    }

    /**
     * Renames an account and/or replaces its displayed identifier. [identifier]: null keeps it, "" clears it, any other
     * value replaces it (only its last 4 letters or digits are kept, as at creation).
     */
    @Transactional
    fun updateAccount(orgId: UUID, id: UUID, expectedVersion: Long, name: String?, identifier: String?): AccountView {
        val access = guard.require(orgId, Permission.SOURCE_MANAGE)
        val before = loadAccount(orgId, id)
        if (before.archived) throw ConflictException("An archived account cannot be edited; restore it first", "ARCHIVED")
        val newName = name?.let { validName(it) } ?: before.name
        val newLast4 = if (identifier == null) before.identifierLast4 else last4(identifier)
        if (newName == before.name && newLast4 == before.identifierLast4) return before
        val n = try {
            jdbc.sql(
                """
                UPDATE financial_account SET name = :n, identifier_last4 = :l4, updated_at = now(), version = version + 1
                WHERE id = :id AND organization_id = :org AND version = :v AND archived_at IS NULL
                """.trimIndent(),
            ).param("n", newName).param("l4", newLast4).param("id", id).param("org", orgId).param("v", expectedVersion).update()
        } catch (e: DuplicateKeyException) {
            throw ConflictException("An account with this name already exists in the source", "DUPLICATE_NAME")
        }
        if (n == 0) throw concurrent()
        audit.record(AuditEntry("financial_account.updated", actorUserId = access.userId, organizationId = orgId, objectType = "financial_account",
            objectId = id.toString(), metadata = mapOf("nameFrom" to before.name, "nameTo" to newName, "identifierChanged" to (newLast4 != before.identifierLast4))))
        return loadAccount(orgId, id)
    }

    /** Imported transactions stay in the registry, in reports and in reconciliation; only new imports are refused. */
    @Transactional
    fun archiveAccount(orgId: UUID, id: UUID) {
        val access = guard.require(orgId, Permission.SOURCE_MANAGE)
        lockAccount(orgId, id)
        val running = jdbc.sql("SELECT count(*) FROM import_job WHERE organization_id = :org AND account_id = :id AND status IN ('PENDING', 'PROCESSING')")
            .param("org", orgId).param("id", id).query(Long::class.java).single()
        if (running > 0) throw ConflictException("An import is still running on this account; wait for it to finish", "ACCOUNT_BUSY")
        val n = jdbc.sql("UPDATE financial_account SET archived_at = now(), updated_at = now(), version = version + 1 WHERE id = :id AND organization_id = :org AND archived_at IS NULL")
            .param("id", id).param("org", orgId).update()
        if (n == 0) throw NotFoundException("Financial account not found")
        audit.record(AuditEntry("financial_account.archived", actorUserId = access.userId, organizationId = orgId, objectType = "financial_account", objectId = id.toString()))
    }

    @Transactional
    fun restoreAccount(orgId: UUID, id: UUID): AccountView {
        val access = guard.require(orgId, Permission.SOURCE_MANAGE)
        val account = loadAccount(orgId, id)
        if (!account.archived) throw NotFoundException("Archived financial account not found")
        val sourceActive = jdbc.sql("SELECT count(*) FROM financial_source WHERE id = :s AND organization_id = :org AND archived_at IS NULL")
            .param("s", account.sourceId).param("org", orgId).query(Long::class.java).single() > 0
        if (!sourceActive) throw ConflictException("Restore the account's source first", "SOURCE_ARCHIVED")
        try {
            jdbc.sql("UPDATE financial_account SET archived_at = NULL, updated_at = now(), version = version + 1 WHERE id = :id AND organization_id = :org AND archived_at IS NOT NULL")
                .param("id", id).param("org", orgId).update()
        } catch (e: DuplicateKeyException) {
            throw ConflictException("An active account of this source already uses this name; rename it first", "DUPLICATE_NAME")
        }
        audit.record(AuditEntry("financial_account.restored", actorUserId = access.userId, organizationId = orgId, objectType = "financial_account", objectId = id.toString()))
        return loadAccount(orgId, id)
    }

    /**
     * Tenant-scoped lookup of an ACTIVE account: an account of another organization is reported as not found.
     * [lockForShare] (inside the caller's transaction) makes a concurrent archive wait for it, or makes it see the
     * archive: an import cannot start on an account archived at the same moment.
     */
    fun findAccount(orgId: UUID, accountId: UUID, lockForShare: Boolean = false): AccountRef = jdbc.sql(
        """
        SELECT a.id, a.currency, s.type FROM financial_account a JOIN financial_source s ON s.id = a.source_id
        WHERE a.id = :id AND a.organization_id = :org AND a.archived_at IS NULL
        """.trimIndent() + if (lockForShare) " FOR SHARE OF a" else "",
    ).param("id", accountId).param("org", orgId)
        .query { rs, _ -> AccountRef(rs.getObject(1, UUID::class.java), orgId, rs.getString(2), SourceType.valueOf(rs.getString(3))) }
        .optional().orElseThrow { NotFoundException("Financial account not found") }

    // Row locks serialize an archive with a concurrent account creation or import start on the same object.
    private fun lockSource(orgId: UUID, id: UUID) {
        jdbc.sql("SELECT id FROM financial_source WHERE id = :id AND organization_id = :org AND archived_at IS NULL FOR UPDATE")
            .param("id", id).param("org", orgId).query(UUID::class.java).optional().orElseThrow { NotFoundException("Financial source not found") }
    }

    private fun lockAccount(orgId: UUID, id: UUID) {
        jdbc.sql("SELECT id FROM financial_account WHERE id = :id AND organization_id = :org AND archived_at IS NULL FOR UPDATE")
            .param("id", id).param("org", orgId).query(UUID::class.java).optional().orElseThrow { NotFoundException("Financial account not found") }
    }

    private fun loadSource(orgId: UUID, id: UUID): SourceView = jdbc.sql("$SOURCE_SELECT WHERE id = :id AND organization_id = :org")
        .param("id", id).param("org", orgId).query { rs, _ -> mapSource(rs) }.optional().orElseThrow { NotFoundException("Financial source not found") }

    private fun loadAccount(orgId: UUID, id: UUID): AccountView = jdbc.sql("$ACCOUNT_SELECT WHERE a.id = :id AND a.organization_id = :org")
        .param("id", id).param("org", orgId).query { rs, _ -> mapAccount(rs) }.optional().orElseThrow { NotFoundException("Financial account not found") }

    private companion object {
        const val SOURCE_SELECT = "SELECT id, name, type, created_at, archived_at, version FROM financial_source"
        const val ACCOUNT_SELECT = """SELECT a.id, a.source_id, s.type, a.name, a.currency, a.identifier_last4, a.created_at, a.archived_at, a.version
            FROM financial_account a JOIN financial_source s ON s.id = a.source_id"""

        fun mapSource(rs: ResultSet) = SourceView(rs.getObject("id", UUID::class.java), rs.getString("name"), SourceType.valueOf(rs.getString("type")),
            rs.getTimestamp("created_at").toInstant(), rs.getTimestamp("archived_at") != null, rs.getLong("version"))

        fun mapAccount(rs: ResultSet) = AccountView(rs.getObject("id", UUID::class.java), rs.getObject("source_id", UUID::class.java),
            SourceType.valueOf(rs.getString("type")), rs.getString("name"), rs.getString("currency"), rs.getString("identifier_last4"),
            rs.getTimestamp("created_at").toInstant(), rs.getTimestamp("archived_at") != null, rs.getLong("version"))

        fun validName(name: String): String {
            val clean = name.trim()
            if (clean.isEmpty() || clean.length > 120) throw ValidationException("name must be 1-120 characters")
            return clean
        }

        /** Only the last 4 letters or digits of an external identifier are retained: full account numbers are not needed. */
        fun last4(identifier: String?): String? = identifier?.filter { it.isLetterOrDigit() }?.takeLast(4)?.takeIf { it.isNotEmpty() }

        fun concurrent() = ConflictException("The item was modified concurrently. Reload and retry.", "CONCURRENT_MODIFICATION")
    }
}
