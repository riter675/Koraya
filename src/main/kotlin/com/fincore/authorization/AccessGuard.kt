package com.fincore.authorization

import com.fincore.shared.domain.ForbiddenException
import com.fincore.shared.domain.NotFoundException
import com.fincore.shared.security.ApiKeyPrincipal
import com.fincore.shared.security.AuthenticatedUser
import com.fincore.shared.security.CurrentPrincipal
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Component
import java.util.UUID

/**
 * [userId] is the person acting: the session user, or the owner of the API key [apiKeyId]. With a key,
 * [scopes] further restricts the role: use [can] rather than `role.has` for every contextual check.
 */
data class OrgAccess(
    val organizationId: UUID, val userId: UUID, val membershipId: UUID, val role: Role,
    val apiKeyId: UUID? = null, val scopes: Set<Permission>? = null,
) {
    fun can(p: Permission): Boolean = role.has(p) && (scopes == null || p in scopes)
}

/**
 * Single enforcement point for tenant isolation + RBAC (deny by default).
 * A user without an ACTIVE membership gets 404 (the organization's existence is not disclosed);
 * a member lacking the permission gets 403. Every organization-scoped query must additionally
 * filter on organization_id (defence in depth).
 */
@Component
class AccessGuard(private val jdbc: JdbcClient) {
    fun require(organizationId: UUID, permission: Permission): OrgAccess {
        val access = when (val p = CurrentPrincipal.get()) {
            is AuthenticatedUser -> membership(organizationId, p.userId)
            // A key exists in one organization only; anywhere else it behaves like a stranger (404).
            is ApiKeyPrincipal -> if (p.organizationId != organizationId) null else membership(organizationId, p.ownerUserId)?.copy(
                apiKeyId = p.keyId,
                scopes = p.scopes.mapNotNull { s -> Permission.entries.firstOrNull { it.name == s && it.machineAllowed } }.toSet(),
            )
        } ?: throw NotFoundException("Organization not found")
        if (!access.can(permission)) throw ForbiddenException()
        return access
    }

    fun membership(organizationId: UUID, userId: UUID): OrgAccess? = jdbc.sql(
        """
        SELECT m.id, m.role FROM organization_member m
        JOIN organization o ON o.id = m.organization_id
        WHERE m.organization_id = :org AND m.user_id = :user AND m.status = 'ACTIVE' AND o.status = 'ACTIVE'
        """.trimIndent(),
    ).param("org", organizationId).param("user", userId)
        .query { rs, _ -> OrgAccess(organizationId, userId, rs.getObject(1, UUID::class.java), Role.valueOf(rs.getString(2))) }
        .optional().orElse(null)
}
