package com.fincore.audit.application

import com.fincore.shared.infrastructure.RequestContext
import com.fincore.shared.infrastructure.Json
import com.fincore.shared.security.CurrentPrincipal
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Propagation
import org.springframework.transaction.annotation.Transactional
import org.springframework.transaction.support.TransactionTemplate
import java.util.UUID

enum class AuditOutcome { SUCCESS, FAILURE, DENIED }

data class AuditEntry(
    val action: String,
    val outcome: AuditOutcome = AuditOutcome.SUCCESS,
    val actorUserId: UUID? = null,
    val organizationId: UUID? = null,
    val objectType: String? = null,
    val objectId: String? = null,
    val metadata: Map<String, Any?> = emptyMap(),
    val ipAddress: String? = null,
)

/**
 * Append-only audit trail. [record] must be called inside the business transaction so the
 * audit row commits or rolls back with the operation it describes. [recordIndependent]
 * is for events whose business transaction does not commit (failed logins, denials).
 * Immutability is enforced by a database trigger (see V1 migration).
 */
@Service
class AuditService(
    private val jdbc: JdbcClient,
    @Qualifier("requiresNewTransactionTemplate") private val requiresNew: TransactionTemplate,
) {
    @Transactional(propagation = Propagation.MANDATORY)
    fun record(entry: AuditEntry) = insert(entry)

    fun recordIndependent(entry: AuditEntry) {
        requiresNew.executeWithoutResult { insert(entry) }
    }

    private fun insert(e: AuditEntry) {
        jdbc.sql(
            """
            INSERT INTO audit_event (id, occurred_at, actor_user_id, organization_id, action, object_type, object_id,
                                     outcome, request_id, ip_address, metadata)
            VALUES (:id, now(), :actor, :org, :action, :objectType, :objectId, :outcome, :requestId, :ip, CAST(:metadata AS jsonb))
            """.trimIndent(),
        )
            .param("id", UUID.randomUUID())
            .param("actor", e.actorUserId)
            .param("org", e.organizationId)
            .param("action", e.action)
            .param("objectType", e.objectType)
            .param("objectId", e.objectId)
            .param("outcome", e.outcome.name)
            .param("requestId", RequestContext.requestId())
            .param("ip", e.ipAddress)
            .param("metadata", Json.write(withCaller(sanitize(e.metadata))))
            .update()
    }

    /** Actions taken with an API key name the key (added after sanitizing, whose key-name filter would redact it). */
    private fun withCaller(meta: Map<String, Any?>): Map<String, Any?> =
        CurrentPrincipal.apiKeyId()?.let { meta + ("viaApiKeyId" to it.toString()) } ?: meta

    companion object {
        private val SENSITIVE = Regex("(?i)(password|secret|token|otp|code|hash|authorization|cookie|key)")

        /** Defensive scrub: secrets must never reach the audit log even if a caller passes them. */
        fun sanitize(meta: Map<String, Any?>): Map<String, Any?> = meta.mapValues { (k, v) ->
            when {
                SENSITIVE.containsMatchIn(k) -> "[REDACTED]"
                v is Map<*, *> -> @Suppress("UNCHECKED_CAST") sanitize(v as Map<String, Any?>)
                else -> v
            }
        }
    }
}
