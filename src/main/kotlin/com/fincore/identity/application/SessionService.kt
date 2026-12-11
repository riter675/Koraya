package com.fincore.identity.application

import com.fincore.audit.application.AuditEntry
import com.fincore.audit.application.AuditService
import com.fincore.shared.domain.NotFoundException
import com.fincore.shared.domain.UnauthorizedException
import com.fincore.shared.infrastructure.Hashing
import com.fincore.shared.infrastructure.TokenGenerator
import com.fincore.shared.security.AuthenticatedUser
import com.fincore.shared.security.BearerTokenAuthenticator
import com.fincore.shared.security.ClientInfo
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Propagation
import org.springframework.transaction.annotation.Transactional
import org.springframework.transaction.support.TransactionTemplate
import java.sql.Timestamp
import java.time.Clock
import java.time.Instant
import java.util.UUID

data class TokenPair(
    val accessToken: String,
    val refreshToken: String,
    val accessTokenExpiresAt: Instant,
    val sessionId: UUID,
    val sessionExpiresAt: Instant,
)

data class SessionView(
    val id: UUID,
    val createdAt: Instant,
    val lastSeenAt: Instant,
    val expiresAt: Instant,
    val ipAddress: String?,
    val userAgent: String?,
    val mfaVerified: Boolean,
    val current: Boolean,
)

/**
 * Server-side sessions with opaque tokens (ADR-0003).
 * - access token: 15 min, checked against the DB on each request => revocation is immediate;
 * - refresh token: single use, rotated on each refresh. Presenting an already-used refresh
 *   token is treated as theft (RFC 9700 §4.14.2): the whole session is revoked.
 */
@Service
class SessionService(
    private val jdbc: JdbcClient,
    private val tokens: TokenGenerator,
    private val props: IdentityProperties,
    private val clock: Clock,
    private val audit: AuditService,
    private val transactionTemplate: TransactionTemplate,
) : BearerTokenAuthenticator {

    @Transactional(propagation = Propagation.MANDATORY)
    fun createSession(userId: UUID, client: ClientInfo, mfaVerified: Boolean): TokenPair {
        val sessionId = UUID.randomUUID()
        val now = clock.instant()
        val expires = now.plus(props.sessionTtl)
        jdbc.sql(
            """
            INSERT INTO user_session (id, user_id, created_at, last_seen_at, expires_at, ip_address, user_agent, mfa_verified)
            VALUES (:id, :u, :now, :now, :exp, :ip, :ua, :mfa)
            """.trimIndent(),
        ).param("id", sessionId).param("u", userId).param("now", Timestamp.from(now)).param("exp", Timestamp.from(expires))
            .param("ip", client.ip).param("ua", client.userAgent).param("mfa", mfaVerified).update()
        return issueTokens(sessionId, expires)
    }

    private fun issueTokens(sessionId: UUID, sessionExpires: Instant): TokenPair {
        val access = tokens.token("fca_")
        val refresh = tokens.token("fcr_")
        val accessExp = minOf(clock.instant().plus(props.accessTokenTtl), sessionExpires)
        jdbc.sql("INSERT INTO access_token (token_hash, session_id, expires_at) VALUES (:h, :s, :e)")
            .param("h", Hashing.sha256(access)).param("s", sessionId).param("e", Timestamp.from(accessExp)).update()
        jdbc.sql("INSERT INTO refresh_token (token_hash, session_id, expires_at) VALUES (:h, :s, :e)")
            .param("h", Hashing.sha256(refresh)).param("s", sessionId).param("e", Timestamp.from(sessionExpires)).update()
        return TokenPair(access, refresh, accessExp, sessionId, sessionExpires)
    }

    override fun authenticate(rawToken: String): AuthenticatedUser? {
        val user = jdbc.sql(
            """
            SELECT s.id AS session_id, u.id AS user_id, u.email
            FROM access_token a
            JOIN user_session s ON s.id = a.session_id
            JOIN app_user u ON u.id = s.user_id
            WHERE a.token_hash = :h AND a.revoked_at IS NULL AND a.expires_at > now()
              AND s.revoked_at IS NULL AND s.expires_at > now() AND u.status = 'ACTIVE'
              AND s.last_seen_at > now() - make_interval(secs => :idle)
            """.trimIndent(),
        ).param("h", Hashing.sha256(rawToken)).param("idle", props.sessionIdleTimeout.toSeconds().toDouble())
            .query { rs, _ -> AuthenticatedUser(rs.getObject("user_id", UUID::class.java), rs.getObject("session_id", UUID::class.java), rs.getString("email")) }
            .optional().orElse(null) ?: return null
        // Throttled activity tracking: at most one write per session per minute.
        jdbc.sql("UPDATE user_session SET last_seen_at = now() WHERE id = :id AND last_seen_at < now() - interval '60 seconds'")
            .param("id", user.sessionId).update()
        return user
    }

    private data class RefreshRow(
        val sessionId: UUID, val userId: UUID, val usedAt: Instant?, val expiresAt: Instant, val sessionRevoked: Boolean, val sessionExpiresAt: Instant,
        val lastSeenAt: Instant,
    )

    /**
     * The reuse branch must COMMIT the revocation and still answer 401, so the transaction is
     * driven explicitly: the outcome is computed and committed first, the error raised after.
     */
    fun refresh(rawRefresh: String, client: ClientInfo): TokenPair =
        transactionTemplate.execute { refreshInTransaction(rawRefresh, client) }
            ?: throw UnauthorizedException("Invalid refresh token", "INVALID_REFRESH_TOKEN")

    private fun refreshInTransaction(rawRefresh: String, client: ClientInfo): TokenPair? {
        val hash = Hashing.sha256(rawRefresh)
        val row = jdbc.sql(
            """
            SELECT r.session_id, s.user_id, r.used_at, r.expires_at, s.revoked_at IS NOT NULL AS revoked, s.expires_at AS session_expires_at, s.last_seen_at
            FROM refresh_token r JOIN user_session s ON s.id = r.session_id
            JOIN app_user u ON u.id = s.user_id
            WHERE r.token_hash = :h AND u.status = 'ACTIVE'
            FOR UPDATE OF r, s
            """.trimIndent(),
        ).param("h", hash).query { rs, _ ->
            RefreshRow(
                rs.getObject("session_id", UUID::class.java), rs.getObject("user_id", UUID::class.java),
                rs.getTimestamp("used_at")?.toInstant(), rs.getTimestamp("expires_at").toInstant(),
                rs.getBoolean("revoked"), rs.getTimestamp("session_expires_at").toInstant(), rs.getTimestamp("last_seen_at").toInstant(),
            )
        }.optional().orElse(null) ?: throw UnauthorizedException("Invalid refresh token", "INVALID_REFRESH_TOKEN")

        val now = clock.instant()
        if (row.sessionRevoked || row.sessionExpiresAt <= now || row.expiresAt <= now) {
            throw UnauthorizedException("Invalid refresh token", "INVALID_REFRESH_TOKEN")
        }
        if (row.usedAt == null && row.lastSeenAt.plus(props.sessionIdleTimeout) <= now) {
            // Inactive too long: close the session for good (committed), so a stolen refresh token kept aside dies with it.
            revokeSessionInternal(row.sessionId, "IDLE_TIMEOUT")
            audit.record(AuditEntry("auth.session.idle_timeout", actorUserId = row.userId, objectType = "session", objectId = row.sessionId.toString(),
                metadata = mapOf("idleTimeoutSeconds" to props.sessionIdleTimeout.toSeconds()), ipAddress = client.ip))
            return null
        }
        if (row.usedAt != null) {
            // Reuse => likely theft: revoke the whole session (committed), then answer 401.
            revokeSessionInternal(row.sessionId, "REFRESH_TOKEN_REUSE")
            audit.record(AuditEntry("auth.refresh_token.reuse_detected", com.fincore.audit.application.AuditOutcome.DENIED,
                actorUserId = row.userId, objectType = "session", objectId = row.sessionId.toString(), ipAddress = client.ip))
            return null
        }
        jdbc.sql("UPDATE refresh_token SET used_at = now() WHERE token_hash = :h").param("h", hash).update()
        jdbc.sql("UPDATE user_session SET last_seen_at = now() WHERE id = :s").param("s", row.sessionId).update()
        jdbc.sql("UPDATE access_token SET revoked_at = now() WHERE session_id = :s AND revoked_at IS NULL").param("s", row.sessionId).update()
        audit.record(AuditEntry("auth.token.refreshed", actorUserId = row.userId, objectType = "session", objectId = row.sessionId.toString(), ipAddress = client.ip))
        return issueTokens(row.sessionId, row.sessionExpiresAt)
    }

    @Transactional
    fun revokeSession(userId: UUID, sessionId: UUID, reason: String, client: ClientInfo?) {
        val owned = jdbc.sql("SELECT count(*) FROM user_session WHERE id = :id AND user_id = :u AND revoked_at IS NULL")
            .param("id", sessionId).param("u", userId).query(Long::class.java).single() > 0
        if (!owned) throw NotFoundException("Session not found")
        revokeSessionInternal(sessionId, reason)
        audit.record(AuditEntry("auth.session.revoked", actorUserId = userId, objectType = "session", objectId = sessionId.toString(),
            metadata = mapOf("reason" to reason), ipAddress = client?.ip))
    }

    /** Revokes every active session of the user, optionally keeping one (e.g. the current). Returns the count. */
    @Transactional(propagation = Propagation.MANDATORY)
    fun revokeAllSessions(userId: UUID, reason: String, except: UUID? = null): Int {
        val ids = jdbc.sql("SELECT id FROM user_session WHERE user_id = :u AND revoked_at IS NULL AND (CAST(:except AS uuid) IS NULL OR id <> :except)")
            .param("u", userId).param("except", except).query(UUID::class.java).list().filterNotNull()
        ids.forEach { revokeSessionInternal(it, reason) }
        return ids.size
    }

    private fun revokeSessionInternal(sessionId: UUID, reason: String) {
        jdbc.sql("UPDATE user_session SET revoked_at = now(), revoke_reason = :r WHERE id = :id AND revoked_at IS NULL")
            .param("r", reason).param("id", sessionId).update()
        jdbc.sql("UPDATE access_token SET revoked_at = now() WHERE session_id = :id AND revoked_at IS NULL").param("id", sessionId).update()
        jdbc.sql("UPDATE refresh_token SET used_at = coalesce(used_at, now()) WHERE session_id = :id").param("id", sessionId).update()
    }

    @Transactional
    fun markMfaVerified(sessionId: UUID) {
        jdbc.sql("UPDATE user_session SET mfa_verified = true WHERE id = :id").param("id", sessionId).update()
    }

    @Transactional(readOnly = true)
    fun isMfaVerified(sessionId: UUID): Boolean =
        jdbc.sql("SELECT mfa_verified FROM user_session WHERE id = :id").param("id", sessionId).query(Boolean::class.java).single()

    @Transactional(readOnly = true)
    fun listSessions(userId: UUID, currentSessionId: UUID): List<SessionView> = jdbc.sql(
        """
        SELECT id, created_at, last_seen_at, expires_at, ip_address, user_agent, mfa_verified FROM user_session
        WHERE user_id = :u AND revoked_at IS NULL AND expires_at > now() ORDER BY last_seen_at DESC LIMIT 100
        """.trimIndent(),
    ).param("u", userId).query { rs, _ ->
        val id = rs.getObject("id", UUID::class.java)
        SessionView(id, rs.getTimestamp("created_at").toInstant(), rs.getTimestamp("last_seen_at").toInstant(),
            rs.getTimestamp("expires_at").toInstant(), rs.getString("ip_address"), rs.getString("user_agent"),
            rs.getBoolean("mfa_verified"), id == currentSessionId)
    }.list()
}
