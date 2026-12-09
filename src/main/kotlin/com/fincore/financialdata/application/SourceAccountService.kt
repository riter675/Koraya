package com.fincore.financialdata.application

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
import java.time.Instant
import java.util.UUID

enum class SourceType { BANK, MOBILE_MONEY, PAYMENT_PROVIDER, INTERNAL_BOOKS, OTHER }

data class SourceView(val id: UUID, val name: String, val type: SourceType, val createdAt: Instant)
data class AccountView(val id: UUID, val sourceId: UUID, val sourceType: SourceType, val name: String, val currency: String,
                       val identifierLast4: String?, val createdAt: Instant)

/** Account as seen by other modules (imports, reconciliation). */
data class AccountRef(val id: UUID, val organizationId: UUID, val currency: String, val sourceType: SourceType)

@Service
class SourceAccountService(private val jdbc: JdbcClient, private val guard: AccessGuard, private val audit: AuditService) {

    @Transactional
    fun createSource(orgId: UUID, name: String, type: SourceType): SourceView {
        val access = guard.require(orgId, Permission.SOURCE_MANAGE)
        val clean = name.trim()
        if (clean.isEmpty() || clean.length > 120) throw ValidationException("name must be 1-120 characters")
        val id = UUID.randomUUID()
        try {
            jdbc.sql("INSERT INTO financial_source (id, organization_id, name, type, created_by) VALUES (:id, :org, :n, :t, :u)")
                .param("id", id).param("org", orgId).param("n", clean).param("t", type.name).param("u", access.userId).update()
        } catch (e: DuplicateKeyException) {
            throw ConflictException("A source with this name already exists", "DUPLICATE_NAME")
        }
        audit.record(AuditEntry("financial_source.created", actorUserId = access.userId, organizationId = orgId, objectType = "financial_source",
            objectId = id.toString(), metadata = mapOf("type" to type.name)))
        return listSources(orgId).first { it.id == id }
    }

    @Transactional(readOnly = true)
    fun listSources(orgId: UUID): List<SourceView> {
        guard.require(orgId, Permission.SOURCE_READ)
        return jdbc.sql("SELECT id, name, type, created_at FROM financial_source WHERE organization_id = :org AND archived_at IS NULL ORDER BY name LIMIT 500")
            .param("org", orgId).query { rs, _ -> SourceView(rs.getObject(1, UUID::class.java), rs.getString(2), SourceType.valueOf(rs.getString(3)), rs.getTimestamp(4).toInstant()) }
            .list()
    }

    @Transactional
    fun createAccount(orgId: UUID, sourceId: UUID, name: String, currency: String, identifier: String?): AccountView {
        val access = guard.require(orgId, Permission.SOURCE_MANAGE)
        val clean = name.trim()
        if (clean.isEmpty() || clean.length > 120) throw ValidationException("name must be 1-120 characters")
        val cur = CurrencyCodes.requireValid(currency.uppercase())
        val sourceExists = jdbc.sql("SELECT count(*) FROM financial_source WHERE id = :s AND organization_id = :org AND archived_at IS NULL")
            .param("s", sourceId).param("org", orgId).query(Long::class.java).single() > 0
        if (!sourceExists) throw NotFoundException("Financial source not found")
        // Only the last 4 characters are retained: full account numbers are not needed here.
        val last4 = identifier?.filter { it.isLetterOrDigit() }?.takeLast(4)?.takeIf { it.isNotEmpty() }
        val id = UUID.randomUUID()
        try {
            jdbc.sql(
                "INSERT INTO financial_account (id, organization_id, source_id, name, currency, identifier_last4, created_by) VALUES (:id, :org, :s, :n, :c, :l4, :u)",
            ).param("id", id).param("org", orgId).param("s", sourceId).param("n", clean).param("c", cur).param("l4", last4).param("u", access.userId).update()
        } catch (e: DuplicateKeyException) {
            throw ConflictException("An account with this name already exists in the source", "DUPLICATE_NAME")
        }
        audit.record(AuditEntry("financial_account.created", actorUserId = access.userId, organizationId = orgId, objectType = "financial_account",
            objectId = id.toString(), metadata = mapOf("currency" to cur, "sourceId" to sourceId.toString())))
        return listAccounts(orgId).first { it.id == id }
    }

    @Transactional(readOnly = true)
    fun listAccounts(orgId: UUID): List<AccountView> {
        guard.require(orgId, Permission.SOURCE_READ)
        return jdbc.sql(
            """
            SELECT a.id, a.source_id, s.type, a.name, a.currency, a.identifier_last4, a.created_at
            FROM financial_account a JOIN financial_source s ON s.id = a.source_id
            WHERE a.organization_id = :org AND a.archived_at IS NULL ORDER BY a.name LIMIT 1000
            """.trimIndent(),
        ).param("org", orgId).query { rs, _ ->
            AccountView(rs.getObject(1, UUID::class.java), rs.getObject(2, UUID::class.java), SourceType.valueOf(rs.getString(3)),
                rs.getString(4), rs.getString(5), rs.getString(6), rs.getTimestamp(7).toInstant())
        }.list()
    }

    /** Tenant-scoped lookup: an account of another organization is reported as not found. */
    fun findAccount(orgId: UUID, accountId: UUID): AccountRef = jdbc.sql(
        """
        SELECT a.id, a.currency, s.type FROM financial_account a JOIN financial_source s ON s.id = a.source_id
        WHERE a.id = :id AND a.organization_id = :org AND a.archived_at IS NULL
        """.trimIndent(),
    ).param("id", accountId).param("org", orgId)
        .query { rs, _ -> AccountRef(rs.getObject(1, UUID::class.java), orgId, rs.getString(2), SourceType.valueOf(rs.getString(3))) }
        .optional().orElseThrow { NotFoundException("Financial account not found") }
}
