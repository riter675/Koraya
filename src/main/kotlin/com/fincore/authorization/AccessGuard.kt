package com.fincore.authorization

import com.fincore.shared.domain.ForbiddenException
import com.fincore.shared.domain.NotFoundException
import com.fincore.shared.security.CurrentUser
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Component
import java.util.UUID

data class OrgAccess(val organizationId: UUID, val userId: UUID, val membershipId: UUID, val role: Role)

/**
 * Single enforcement point for tenant isolation + RBAC (deny by default).
 * A user without an ACTIVE membership gets 404 (the organization's existence is not disclosed);
 * a member lacking the permission gets 403. Every organization-scoped query must additionally
 * filter on organization_id (defence in depth).
 */
@Component
class AccessGuard(private val jdbc: JdbcClient) {
    fun require(organizationId: UUID, permission: Permission): OrgAccess {
        val user = CurrentUser.get()
        val access = membership(organizationId, user.userId) ?: throw NotFoundException("Organization not found")
        if (!access.role.has(permission)) throw ForbiddenException()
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
