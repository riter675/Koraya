package com.fincore.audit.application

import com.fincore.authorization.AccessGuard
import com.fincore.authorization.Permission
import com.fincore.shared.paging.PageRequest
import com.fincore.shared.paging.PageResponse
import com.fincore.shared.domain.NotFoundException
import com.fincore.shared.infrastructure.Json
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import tools.jackson.module.kotlin.readValue
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

data class AuditEventView(
    val id: UUID, val occurredAt: Instant, val actorUserId: UUID?, val organizationId: UUID?, val action: String,
    val objectType: String?, val objectId: String?, val outcome: String, val requestId: String?, val metadata: Map<String, Any?>,
)

data class AuditFilter(
    val actorUserId: UUID? = null, val action: String? = null, val objectType: String? = null, val objectId: String? = null,
    val outcome: String? = null, val from: Instant? = null, val to: Instant? = null,
)

/** Read side of the audit trail, always scoped to one organization (AUD-003). */
@Service
class AuditQueryService(private val jdbc: JdbcClient, private val guard: AccessGuard, private val audit: AuditService) {

    @Transactional
    fun search(orgId: UUID, f: AuditFilter, page: PageRequest): PageResponse<AuditEventView> {
        val access = guard.require(orgId, Permission.AUDIT_READ)
        val where = """
            WHERE organization_id = :org
              AND (CAST(:actor AS uuid) IS NULL OR actor_user_id = :actor)
              AND (CAST(:action AS text) IS NULL OR action = :action)
              AND (CAST(:otype AS text) IS NULL OR object_type = :otype)
              AND (CAST(:oid AS text) IS NULL OR object_id = :oid)
              AND (CAST(:outcome AS text) IS NULL OR outcome = :outcome)
              AND (CAST(:from AS timestamptz) IS NULL OR occurred_at >= :from)
              AND (CAST(:to AS timestamptz) IS NULL OR occurred_at < :to)
        """.trimIndent()
        fun bind(spec: JdbcClient.StatementSpec) = spec.param("org", orgId).param("actor", f.actorUserId).param("action", f.action)
            .param("otype", f.objectType).param("oid", f.objectId).param("outcome", f.outcome)
            .param("from", f.from?.let { Timestamp.from(it) }).param("to", f.to?.let { Timestamp.from(it) })
        val total = bind(jdbc.sql("SELECT count(*) FROM audit_event $where")).query(Long::class.java).single()
        val items = bind(jdbc.sql("SELECT * FROM audit_event $where ORDER BY occurred_at DESC, id LIMIT :limit OFFSET :offset"))
            .param("limit", page.size).param("offset", page.offset).query(::map).list()
        // Reading the audit trail is itself a sensitive, audited action.
        audit.record(AuditEntry("audit.events.searched", actorUserId = access.userId, organizationId = orgId, objectType = "audit_event",
            metadata = mapOf("filters" to listOfNotNull(f.action?.let { "action" }, f.actorUserId?.let { "actor" }, f.objectType?.let { "objectType" }))))
        return PageResponse.of(items, page, total)
    }

    @Transactional(readOnly = true)
    fun get(orgId: UUID, id: UUID): AuditEventView {
        guard.require(orgId, Permission.AUDIT_READ)
        return jdbc.sql("SELECT * FROM audit_event WHERE id = :id AND organization_id = :org").param("id", id).param("org", orgId)
            .query(::map).optional().orElseThrow { NotFoundException("Audit event not found") }
    }

    /** Change history of one object; readable by anyone allowed to read the organization. */
    @Transactional(readOnly = true)
    fun objectHistory(orgId: UUID, objectType: String, objectId: String, page: PageRequest): PageResponse<AuditEventView> {
        guard.require(orgId, Permission.ORG_READ)
        val total = jdbc.sql("SELECT count(*) FROM audit_event WHERE organization_id = :org AND object_type = :t AND object_id = :o")
            .param("org", orgId).param("t", objectType).param("o", objectId).query(Long::class.java).single()
        val items = jdbc.sql("SELECT * FROM audit_event WHERE organization_id = :org AND object_type = :t AND object_id = :o ORDER BY occurred_at DESC LIMIT :l OFFSET :off")
            .param("org", orgId).param("t", objectType).param("o", objectId).param("l", page.size).param("off", page.offset).query(::map).list()
        return PageResponse.of(items, page, total)
    }

    private fun map(rs: ResultSet, @Suppress("UNUSED_PARAMETER") n: Int) = AuditEventView(
        rs.getObject("id", UUID::class.java), rs.getTimestamp("occurred_at").toInstant(), rs.getObject("actor_user_id", UUID::class.java),
        rs.getObject("organization_id", UUID::class.java), rs.getString("action"), rs.getString("object_type"), rs.getString("object_id"),
        rs.getString("outcome"), rs.getString("request_id"), Json.mapper.readValue(rs.getString("metadata")),
    )
}
