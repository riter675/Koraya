package com.fincore.authorization

import com.fincore.shared.domain.ForbiddenException
import com.fincore.shared.domain.NotFoundException
import com.fincore.shared.security.ApiKeyPrincipal
import com.fincore.shared.security.AuthenticatedUser
import com.fincore.shared.infrastructure.PersonalFeature
import com.fincore.shared.security.CurrentPrincipal
import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.transaction.support.TransactionSynchronizationManager
import org.springframework.stereotype.Component
import java.util.UUID

/**
 * [userId] is the person acting: the session user, or the owner of the API key [apiKeyId]. With a key,
 * [scopes] further restricts the role: use [can] rather than `role.has` for every contextual check.
 */
data class OrgAccess(
    val organizationId: UUID, val userId: UUID, val membershipId: UUID, val role: Role,
    val apiKeyId: UUID? = null, val scopes: Set<Permission>? = null, val kind: SpaceKind = SpaceKind.BUSINESS,
) {
    fun can(p: Permission): Boolean = p.existsIn(kind) && role.has(p) && (scopes == null || p in scopes)
}

/**
 * Single enforcement point for tenant isolation + RBAC (deny by default).
 * A user without an ACTIVE membership gets 404 (the organization's existence is not disclosed);
 * a member lacking the permission gets 403. Every organization-scoped query must additionally
 * filter on organization_id (defence in depth).
 */
@ConfigurationProperties(prefix = "fincore.tenancy")
data class TenancyProperties(
    /**
     * Fail when a tenant check runs outside a transaction, where row-level security could not be applied. On by
     * default so a non-transactional tenant path fails closed instead of silently losing the second barrier.
     */
    val requireTransaction: Boolean = true,
)

@Component
class AccessGuard(private val jdbc: JdbcClient, private val props: TenancyProperties, private val personal: PersonalFeature) {
    /** Checks membership and permission and enters the tenant context (RLS) for the current transaction. */
    fun require(organizationId: UUID, permission: Permission): OrgAccess = authorize(organizationId, permission).also { enterTenantContext(organizationId) }

    /**
     * Check only, for early rejection before a transaction is opened. The work itself must still call
     * [require] inside its transaction.
     */
    fun authorize(organizationId: UUID, permission: Permission): OrgAccess {
        val access = when (val p = CurrentPrincipal.get()) {
            is AuthenticatedUser -> membership(organizationId, p.userId)
            // A key exists in one organization only; anywhere else it behaves like a stranger (404).
            is ApiKeyPrincipal -> if (p.organizationId != organizationId) null else membership(organizationId, p.ownerUserId)?.copy(
                apiKeyId = p.keyId,
                scopes = p.scopes.mapNotNull { s -> Permission.entries.firstOrNull { it.name == s && it.machineAllowed } }.toSet(),
            )
        } ?: throw NotFoundException("Organization not found")
        // KORAYA Personnel switched off (D3): a personal space does not exist for anyone, owner included.
        if (access.kind == SpaceKind.PERSONAL && !personal.enabled) throw NotFoundException("Organization not found")
        val principal = CurrentPrincipal.get()
        if (principal is AuthenticatedUser && !satisfiesMfaPolicy(organizationId, principal)) {
            throw ForbiddenException("This organization requires two-factor authentication", "MFA_REQUIRED_BY_ORGANIZATION")
        }
        if (!permission.existsIn(access.kind)) {
            throw ForbiddenException("This operation does not exist in a ${access.kind.name.lowercase()} space", "NOT_AVAILABLE_FOR_SPACE_KIND")
        }
        if (!access.can(permission)) throw ForbiddenException()
        return access
    }

    /**
     * When the organization requires it, a person acts only from a session verified with a second factor that
     * is still enabled on their account. API keys are not concerned: they are created from such a session and
     * carry no administration permission.
     */
    private fun satisfiesMfaPolicy(organizationId: UUID, user: AuthenticatedUser): Boolean = jdbc.sql(
        """
        SELECT NOT o.require_mfa OR EXISTS (
            SELECT 1 FROM user_session s JOIN mfa_totp_factor f ON f.user_id = s.user_id AND f.status = 'ACTIVE'
            WHERE s.id = :session AND s.user_id = :user AND s.mfa_verified)
        FROM organization o WHERE o.id = :org
        """.trimIndent(),
    ).param("org", organizationId).param("session", user.sessionId).param("user", user.userId).query(Boolean::class.java).optional().orElse(false)

    /**
     * Defence in depth (ADR-0014): for the rest of the transaction, queries run as the non-owner role
     * `fincore_app` with `app.org_id` set, so PostgreSQL row-level security hides and refuses other
     * tenants' rows even if a query forgets its organization filter. Both settings are transaction-local
     * and vanish at commit/rollback, before the connection returns to the pool.
     */
    private fun enterTenantContext(organizationId: UUID) {
        if (!TransactionSynchronizationManager.isActualTransactionActive()) {
            // Without a transaction SET LOCAL would not hold. Tests run strict so every tenant path is covered.
            check(!props.requireTransaction) { "AccessGuard.require must run inside a transaction (row-level security)" }
            return
        }
        jdbc.sql("SELECT set_config('app.org_id', :org, true)").param("org", organizationId.toString()).query(String::class.java).single()
        jdbc.sql("SET LOCAL ROLE fincore_app").update()
    }

    fun membership(organizationId: UUID, userId: UUID): OrgAccess? = jdbc.sql(
        """
        SELECT m.id, m.role, o.kind FROM organization_member m
        JOIN organization o ON o.id = m.organization_id
        WHERE m.organization_id = :org AND m.user_id = :user AND m.status = 'ACTIVE' AND o.status = 'ACTIVE'
        """.trimIndent(),
    ).param("org", organizationId).param("user", userId)
        .query { rs, _ -> OrgAccess(organizationId, userId, rs.getObject(1, UUID::class.java), Role.valueOf(rs.getString(2)),
            kind = SpaceKind.valueOf(rs.getString(3))) }
        .optional().orElse(null)
}
