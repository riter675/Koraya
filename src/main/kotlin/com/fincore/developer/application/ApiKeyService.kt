package com.fincore.developer.application

import com.fincore.audit.application.AuditEntry
import com.fincore.audit.application.AuditService
import com.fincore.authorization.AccessGuard
import com.fincore.authorization.Permission
import com.fincore.shared.domain.BusinessRuleException
import com.fincore.shared.domain.ForbiddenException
import com.fincore.shared.domain.NotFoundException
import com.fincore.shared.domain.ValidationException
import com.fincore.shared.infrastructure.Hashing
import com.fincore.shared.infrastructure.TokenGenerator
import com.fincore.shared.security.ApiKeyAuthenticator
import com.fincore.shared.security.ApiKeyPrincipal
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.sql.ResultSet
import java.time.Instant
import java.util.UUID

data class ApiKeyView(
    val id: UUID, val name: String, val prefix: String, val scopes: List<String>, val rateLimitPerMinute: Int,
    val createdBy: UUID, val createdAt: Instant, val expiresAt: Instant, val lastUsedAt: Instant?, val revokedAt: Instant?, val status: String,
)

/** The secret appears in this response only; it cannot be retrieved later. */
data class CreatedApiKey(val apiKey: ApiKeyView, val secret: String)

data class ApiKeyInput(val name: String, val scopes: List<String>, val expiresInDays: Int?, val rateLimitPerMinute: Int?)

/**
 * Organization-bound API keys (DEV-001). A key acts for its creator in one organization, limited to its
 * scopes AND to the creator's current role: demoting or removing the creator shrinks or disables the key.
 * Only a SHA-256 digest of the 256-bit secret is stored.
 */
@Service
class ApiKeyService(
    private val jdbc: JdbcClient,
    private val guard: AccessGuard,
    private val audit: AuditService,
    private val tokens: TokenGenerator,
) : ApiKeyAuthenticator {

    @Transactional
    fun create(orgId: UUID, input: ApiKeyInput): CreatedApiKey {
        val access = guard.require(orgId, Permission.API_KEY_MANAGE)
        val name = input.name.trim()
        if (name.isEmpty() || name.length > 100) throw ValidationException("name must be 1-100 characters", fieldErrors = mapOf("name" to "1-100 characters"))
        val days = input.expiresInDays ?: 90
        if (days !in 1..365) throw ValidationException("expiresInDays must be 1-365", fieldErrors = mapOf("expiresInDays" to "1-365"))
        val limit = input.rateLimitPerMinute ?: 600
        if (limit !in 1..6000) throw ValidationException("rateLimitPerMinute must be 1-6000", fieldErrors = mapOf("rateLimitPerMinute" to "1-6000"))
        if (input.scopes.isEmpty() || input.scopes.size > 60) throw ValidationException("scopes must list 1-60 permissions", code = "INVALID_SCOPE")
        val scopes = input.scopes.map { s ->
            val p = Permission.entries.firstOrNull { it.name == s } ?: throw ValidationException("Unknown scope $s".take(120), code = "INVALID_SCOPE")
            if (!p.machineAllowed) throw ValidationException("Scope ${p.name} cannot be granted to an API key", code = "INVALID_SCOPE")
            // Anti-escalation: a key never carries more than its creator holds.
            if (!access.can(p)) throw ForbiddenException("You cannot grant ${p.name}, which your role does not have", "SCOPE_EXCEEDS_ROLE")
            p.name
        }.distinct().sorted()
        val active = jdbc.sql("SELECT count(*) FROM api_key WHERE organization_id = :org AND revoked_at IS NULL AND expires_at > now()")
            .param("org", orgId).query(Long::class.java).single()
        if (active >= MAX_ACTIVE_KEYS) throw BusinessRuleException("At most $MAX_ACTIVE_KEYS active API keys per organization", "TOO_MANY_API_KEYS")

        val secret = tokens.token(ApiKeyAuthenticator.API_KEY_PREFIX)
        val id = UUID.randomUUID()
        jdbc.sql(
            """
            INSERT INTO api_key (id, organization_id, name, token_prefix, token_hash, scopes, rate_limit_per_minute, created_by, expires_at)
            VALUES (:id, :org, :name, :prefix, :hash, CAST(:scopes AS text[]), :limit, :by, now() + make_interval(days => :days))
            """.trimIndent(),
        ).param("id", id).param("org", orgId).param("name", name).param("prefix", secret.take(12)).param("hash", Hashing.sha256(secret))
            .param("scopes", "{" + scopes.joinToString(",") + "}").param("limit", limit).param("by", access.userId).param("days", days).update()
        audit.record(AuditEntry("api_key.created", actorUserId = access.userId, organizationId = orgId, objectType = "api_key", objectId = id.toString(),
            metadata = mapOf("name" to name, "scopes" to scopes, "expiresInDays" to days, "rateLimitPerMinute" to limit)))
        return CreatedApiKey(load(orgId, id), secret)
    }

    @Transactional(readOnly = true)
    fun list(orgId: UUID): List<ApiKeyView> {
        guard.require(orgId, Permission.API_KEY_MANAGE)
        return jdbc.sql("SELECT * FROM api_key WHERE organization_id = :org ORDER BY created_at DESC LIMIT 200")
            .param("org", orgId).query { rs, _ -> map(rs) }.list()
    }

    @Transactional(readOnly = true)
    fun get(orgId: UUID, id: UUID): ApiKeyView {
        guard.require(orgId, Permission.API_KEY_MANAGE)
        return load(orgId, id)
    }

    /** Immediate: the next request with the key is rejected (keys are checked against the database each time). */
    @Transactional
    fun revoke(orgId: UUID, id: UUID): ApiKeyView {
        val access = guard.require(orgId, Permission.API_KEY_MANAGE)
        load(orgId, id)
        val n = jdbc.sql("UPDATE api_key SET revoked_at = now(), revoked_by = :u WHERE id = :id AND organization_id = :org AND revoked_at IS NULL")
            .param("u", access.userId).param("id", id).param("org", orgId).update()
        if (n == 1) {
            audit.record(AuditEntry("api_key.revoked", actorUserId = access.userId, organizationId = orgId, objectType = "api_key", objectId = id.toString()))
        }
        return load(orgId, id)
    }

    /**
     * Resolves a presented key. Valid only if not revoked or expired, the organization is active and the
     * creator is still an active member with an active account.
     */
    @Transactional
    override fun authenticate(rawToken: String): ApiKeyPrincipal? {
        if (!TOKEN_PATTERN.matches(rawToken)) return null
        val principal = jdbc.sql(
            """
            SELECT k.id, k.organization_id, k.created_by, array_to_string(k.scopes, ',') AS scopes, k.rate_limit_per_minute
            FROM api_key k
            JOIN organization o ON o.id = k.organization_id AND o.status = 'ACTIVE'
            JOIN organization_member m ON m.organization_id = k.organization_id AND m.user_id = k.created_by AND m.status = 'ACTIVE'
            JOIN app_user u ON u.id = k.created_by AND u.status = 'ACTIVE'
            WHERE k.token_hash = :h AND k.revoked_at IS NULL AND k.expires_at > now()
            """.trimIndent(),
        ).param("h", Hashing.sha256(rawToken)).query { rs, _ ->
            ApiKeyPrincipal(rs.getObject(1, UUID::class.java), rs.getObject(2, UUID::class.java), rs.getObject(3, UUID::class.java),
                rs.getString(4).split(',').toSet(), rs.getInt(5))
        }.optional().orElse(null) ?: return null
        // Throttled usage tracking: at most one write per key per minute.
        jdbc.sql("UPDATE api_key SET last_used_at = now() WHERE id = :id AND (last_used_at IS NULL OR last_used_at < now() - interval '60 seconds')")
            .param("id", principal.keyId).update()
        return principal
    }

    private fun load(orgId: UUID, id: UUID): ApiKeyView =
        jdbc.sql("SELECT * FROM api_key WHERE id = :id AND organization_id = :org").param("id", id).param("org", orgId)
            .query { rs, _ -> map(rs) }.optional().orElseThrow { NotFoundException("API key not found") }

    private fun map(rs: ResultSet): ApiKeyView {
        val revoked = rs.getTimestamp("revoked_at")?.toInstant()
        val expires = rs.getTimestamp("expires_at").toInstant()
        @Suppress("UNCHECKED_CAST")
        val scopes = (rs.getArray("scopes").array as Array<String>).toList()
        return ApiKeyView(
            rs.getObject("id", UUID::class.java), rs.getString("name"), rs.getString("token_prefix"), scopes, rs.getInt("rate_limit_per_minute"),
            rs.getObject("created_by", UUID::class.java), rs.getTimestamp("created_at").toInstant(), expires,
            rs.getTimestamp("last_used_at")?.toInstant(), revoked,
            when { revoked != null -> "REVOKED"; expires.isBefore(Instant.now()) -> "EXPIRED"; else -> "ACTIVE" },
        )
    }

    companion object {
        const val MAX_ACTIVE_KEYS = 25
        /** fck_ + base64url of 32 bytes. */
        private val TOKEN_PATTERN = Regex("^fck_[A-Za-z0-9_-]{43}$")
    }
}
