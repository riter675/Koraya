package com.fincore.expenses.application

import com.fincore.audit.application.AuditEntry
import com.fincore.audit.application.AuditService
import com.fincore.authorization.AccessGuard
import com.fincore.authorization.Permission
import com.fincore.identity.domain.EmailAddress
import com.fincore.shared.domain.ConflictException
import com.fincore.shared.domain.NotFoundException
import com.fincore.shared.domain.ValidationException
import com.fincore.shared.paging.PageRequest
import com.fincore.shared.paging.PageResponse
import org.springframework.dao.DuplicateKeyException
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.sql.ResultSet
import java.time.Instant
import java.util.UUID

data class SupplierView(
    val id: UUID, val name: String, val taxId: String?, val email: String?, val phone: String?, val notes: String?,
    val archived: Boolean, val createdAt: Instant, val updatedAt: Instant, val version: Long,
)

data class SupplierInput(val name: String?, val taxId: String?, val email: String?, val phone: String?, val notes: String?)

@Service
class SupplierService(private val jdbc: JdbcClient, private val guard: AccessGuard, private val audit: AuditService) {

    @Transactional
    fun create(orgId: UUID, input: SupplierInput): SupplierView {
        val access = guard.require(orgId, Permission.SUPPLIER_MANAGE)
        val v = validate(input, requireName = true)
        val id = UUID.randomUUID()
        duplicateAware {
            jdbc.sql(
                """
                INSERT INTO supplier (id, organization_id, name, tax_id, email, phone, notes, created_by)
                VALUES (:id, :org, :name, :tax, :email, :phone, :notes, :u)
                """.trimIndent(),
            ).param("id", id).param("org", orgId).param("name", v.name).param("tax", v.taxId).param("email", v.email)
                .param("phone", v.phone).param("notes", v.notes).param("u", access.userId).update()
        }
        audit.record(AuditEntry("supplier.created", actorUserId = access.userId, organizationId = orgId, objectType = "supplier", objectId = id.toString()))
        return load(orgId, id)
    }

    /** Partial update guarded by the version read by the client (If-Match): lost updates are rejected. */
    @Transactional
    fun update(orgId: UUID, id: UUID, expectedVersion: Long, input: SupplierInput): SupplierView {
        val access = guard.require(orgId, Permission.SUPPLIER_MANAGE)
        val current = load(orgId, id)
        if (current.archived) throw ConflictException("Archived suppliers cannot be modified", "SUPPLIER_ARCHIVED")
        val merged = SupplierInput(
            name = input.name ?: current.name,
            taxId = if (input.taxId != null) input.taxId else current.taxId,
            email = if (input.email != null) input.email else current.email,
            phone = if (input.phone != null) input.phone else current.phone,
            notes = if (input.notes != null) input.notes else current.notes,
        )
        val v = validate(merged, requireName = true)
        val updated = duplicateAware {
            jdbc.sql(
                """
                UPDATE supplier SET name = :name, tax_id = :tax, email = :email, phone = :phone, notes = :notes,
                       updated_at = now(), version = version + 1
                WHERE id = :id AND organization_id = :org AND version = :v AND archived_at IS NULL
                """.trimIndent(),
            ).param("name", v.name).param("tax", v.taxId).param("email", v.email).param("phone", v.phone).param("notes", v.notes)
                .param("id", id).param("org", orgId).param("v", expectedVersion).update()
        }
        if (updated == 0) throw ConflictException("The supplier was modified concurrently. Reload and retry.", "CONCURRENT_MODIFICATION")
        val changed = listOf("name" to (current.name to v.name), "taxId" to (current.taxId to v.taxId), "email" to (current.email to v.email),
            "phone" to (current.phone to v.phone), "notes" to (current.notes to v.notes)).filter { it.second.first != it.second.second }.map { it.first }
        audit.record(AuditEntry("supplier.updated", actorUserId = access.userId, organizationId = orgId, objectType = "supplier",
            objectId = id.toString(), metadata = mapOf("changedFields" to changed)))
        return load(orgId, id)
    }

    @Transactional
    fun archive(orgId: UUID, id: UUID) {
        val access = guard.require(orgId, Permission.SUPPLIER_MANAGE)
        val n = jdbc.sql("UPDATE supplier SET archived_at = now(), updated_at = now(), version = version + 1 WHERE id = :id AND organization_id = :org AND archived_at IS NULL")
            .param("id", id).param("org", orgId).update()
        if (n == 0) throw NotFoundException("Supplier not found")
        audit.record(AuditEntry("supplier.archived", actorUserId = access.userId, organizationId = orgId, objectType = "supplier", objectId = id.toString()))
    }

    @Transactional(readOnly = true)
    fun get(orgId: UUID, id: UUID): SupplierView {
        guard.require(orgId, Permission.SUPPLIER_READ)
        return load(orgId, id)
    }

    @Transactional(readOnly = true)
    fun list(orgId: UUID, query: String?, includeArchived: Boolean, page: PageRequest): PageResponse<SupplierView> {
        guard.require(orgId, Permission.SUPPLIER_READ)
        val q = query?.trim()?.takeIf { it.isNotEmpty() }?.take(100)
        val where = buildString {
            append("organization_id = :org")
            if (!includeArchived) append(" AND archived_at IS NULL")
            if (q != null) append(" AND (name ILIKE :q ESCAPE '\\' OR tax_id ILIKE :q ESCAPE '\\')")
        }
        val like = q?.let { "%" + it.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%" }
        var count = jdbc.sql("SELECT count(*) FROM supplier WHERE $where").param("org", orgId)
        var select = jdbc.sql("SELECT $COLUMNS FROM supplier WHERE $where ORDER BY lower(name), id LIMIT :limit OFFSET :offset")
            .param("org", orgId).param("limit", page.size).param("offset", page.offset)
        if (like != null) {
            count = count.param("q", like)
            select = select.param("q", like)
        }
        return PageResponse.of(select.query { rs, _ -> map(rs) }.list(), page, count.query(Long::class.java).single())
    }

    /** Tenant-scoped check used by expenses: the supplier must exist and be active. */
    fun requireActive(orgId: UUID, id: UUID) {
        val ok = jdbc.sql("SELECT count(*) FROM supplier WHERE id = :id AND organization_id = :org AND archived_at IS NULL")
            .param("id", id).param("org", orgId).query(Long::class.java).single() > 0
        if (!ok) throw ValidationException("Supplier not found or archived", code = "INVALID_SUPPLIER")
    }

    private fun load(orgId: UUID, id: UUID): SupplierView =
        jdbc.sql("SELECT $COLUMNS FROM supplier WHERE id = :id AND organization_id = :org").param("id", id).param("org", orgId)
            .query { rs, _ -> map(rs) }.optional().orElseThrow { NotFoundException("Supplier not found") }

    private fun validate(i: SupplierInput, requireName: Boolean): SupplierInput {
        val errors = mutableMapOf<String, String>()
        val name = i.name?.trim()
        if (requireName && (name.isNullOrEmpty() || name.length > 160)) errors["name"] = "must be 1-160 characters"
        val tax = i.taxId?.trim()?.uppercase()?.takeIf { it.isNotEmpty() }
        if (tax != null && !TAX_ID.matches(tax)) errors["taxId"] = "must be 3-40 letters, digits, '-', '/' or '.'"
        val email = i.email?.trim()?.takeIf { it.isNotEmpty() }
        if (email != null) {
            try { EmailAddress.requireValid(email) } catch (e: ValidationException) { errors["email"] = "invalid email address" }
        }
        val phone = i.phone?.replace(" ", "")?.takeIf { it.isNotEmpty() }
        if (phone != null && !PHONE.matches(phone)) errors["phone"] = "must be in international format, e.g. +22890123456"
        val notes = i.notes?.trim()?.takeIf { it.isNotEmpty() }
        if (notes != null && notes.length > 1000) errors["notes"] = "must be at most 1000 characters"
        if (errors.isNotEmpty()) throw ValidationException("The supplier contains invalid fields", fieldErrors = errors)
        return SupplierInput(name, tax, email?.lowercase(), phone, notes)
    }

    private fun <T> duplicateAware(block: () -> T): T = try {
        block()
    } catch (e: DuplicateKeyException) {
        throw ConflictException("A supplier with this name or tax id already exists", "DUPLICATE_SUPPLIER")
    }

    private fun map(rs: ResultSet) = SupplierView(
        rs.getObject("id", UUID::class.java), rs.getString("name"), rs.getString("tax_id"), rs.getString("email"), rs.getString("phone"),
        rs.getString("notes"), rs.getTimestamp("archived_at") != null, rs.getTimestamp("created_at").toInstant(),
        rs.getTimestamp("updated_at").toInstant(), rs.getLong("version"),
    )

    companion object {
        private const val COLUMNS = "id, name, tax_id, email, phone, notes, archived_at, created_at, updated_at, version"
        private val TAX_ID = Regex("^[A-Z0-9./-]{3,40}$")
        private val PHONE = Regex("^\\+[1-9][0-9]{7,14}$")
    }
}
