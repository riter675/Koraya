package com.fincore.organizations.application

import com.fincore.shared.events.ProductEvents
import com.fincore.shared.events.ProductEvent
import com.fincore.audit.application.AuditEntry
import com.fincore.audit.application.AuditService
import com.fincore.authorization.AccessGuard
import com.fincore.authorization.OrgAccess
import com.fincore.authorization.Permission
import com.fincore.authorization.Role
import com.fincore.notifications.EmailOutbox
import com.fincore.notifications.EmailTemplate
import com.fincore.shared.domain.BusinessRuleException
import com.fincore.shared.domain.ConflictException
import com.fincore.shared.domain.ForbiddenException
import com.fincore.shared.domain.NotFoundException
import com.fincore.shared.domain.ValidationException
import com.fincore.shared.infrastructure.Hashing
import com.fincore.shared.infrastructure.TokenGenerator
import com.fincore.shared.security.CurrentUser
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.sql.Timestamp
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.UUID

data class MemberView(val membershipId: UUID, val userId: UUID, val email: String, val firstName: String, val lastName: String,
                      val role: String, val status: String, val joinedAt: Instant, val revokedAt: Instant?,
                      /** Two-factor authentication is enabled on the member's account. */
                      val mfaEnabled: Boolean = false)

data class InvitationView(val id: UUID, val email: String, val role: String, val status: String, val expiresAt: Instant, val createdAt: Instant)

data class InvitationCreated(val invitation: InvitationView)

/**
 * Members join only by accepting an invitation sent to their email (no silent enrolment).
 * Contextual rules on top of RBAC:
 *  - nobody grants, changes or revokes a role ranked above their own;
 *  - only an OWNER can grant/revoke OWNER;
 *  - the last OWNER cannot be removed or downgraded;
 *  - members cannot change their own role.
 * The organization row is locked (FOR UPDATE) for owner-count-sensitive operations so two
 * concurrent demotions cannot leave the tenant without an owner.
 */
@Service
class MembershipService(
    private val jdbc: JdbcClient,
    private val guard: AccessGuard,
    private val audit: AuditService,
    private val tokens: TokenGenerator,
    private val emails: EmailOutbox,
    private val clock: Clock,
    private val product: ProductEvents,
) {
    private val invitationTtl = Duration.ofDays(7)

    @Transactional(readOnly = true)
    fun list(orgId: UUID, includeRevoked: Boolean): List<MemberView> {
        guard.require(orgId, Permission.MEMBER_READ)
        return jdbc.sql(
            """
            SELECT m.id, m.user_id, u.email, u.first_name, u.last_name, m.role, m.status, m.joined_at, m.revoked_at,
                   EXISTS (SELECT 1 FROM mfa_totp_factor f WHERE f.user_id = m.user_id AND f.status = 'ACTIVE') AS mfa
            FROM organization_member m JOIN app_user u ON u.id = m.user_id
            WHERE m.organization_id = :org AND (:all OR m.status = 'ACTIVE')
            ORDER BY m.joined_at LIMIT 1000
            """.trimIndent(),
        ).param("org", orgId).param("all", includeRevoked).query { rs, _ ->
            MemberView(rs.getObject(1, UUID::class.java), rs.getObject(2, UUID::class.java), rs.getString(3), rs.getString(4),
                rs.getString(5), rs.getString(6), rs.getString(7), rs.getTimestamp(8).toInstant(), rs.getTimestamp(9)?.toInstant(),
                rs.getBoolean(10))
        }.list()
    }

    @Transactional
    fun invite(orgId: UUID, email: String, role: Role): InvitationCreated {
        val access = guard.require(orgId, Permission.MEMBER_MANAGE)
        requireCanGrant(access, role)
        val normalized = email.trim().lowercase()
        if (!Regex("^[^@\\s]{1,64}@[^@\\s]{1,185}\\.[A-Za-z]{2,24}$").matches(normalized)) throw ValidationException("Invalid email address", code = "INVALID_EMAIL")
        val alreadyMember = jdbc.sql(
            "SELECT count(*) FROM organization_member m JOIN app_user u ON u.id = m.user_id WHERE m.organization_id = :org AND m.status = 'ACTIVE' AND u.email_normalized = :e",
        ).param("org", orgId).param("e", normalized).query(Long::class.java).single() > 0
        if (alreadyMember) throw ConflictException("This person is already a member", "ALREADY_MEMBER")
        // A new invitation supersedes a pending one for the same address.
        jdbc.sql("UPDATE organization_invitation SET status = 'REVOKED', updated_at = now() WHERE organization_id = :org AND email_normalized = :e AND status = 'PENDING'")
            .param("org", orgId).param("e", normalized).update()
        val raw = tokens.token("fci_")
        val id = UUID.randomUUID()
        val expires = clock.instant().plus(invitationTtl)
        jdbc.sql(
            """
            INSERT INTO organization_invitation (id, organization_id, email_normalized, role, token_hash, status, invited_by, expires_at)
            VALUES (:id, :org, :e, :role, :h, 'PENDING', :by, :exp)
            """.trimIndent(),
        ).param("id", id).param("org", orgId).param("e", normalized).param("role", role.name).param("h", Hashing.sha256(raw))
            .param("by", access.userId).param("exp", Timestamp.from(expires)).update()
        val orgName = jdbc.sql("SELECT coalesce(trade_name, legal_name) FROM organization WHERE id = :id").param("id", orgId).query(String::class.java).single()
        emails.enqueue(normalized, EmailTemplate.INVITATION, mapOf("token" to raw, "organization" to orgName), orgId)
        audit.record(AuditEntry("organization.invitation.created", actorUserId = access.userId, organizationId = orgId,
            objectType = "invitation", objectId = id.toString(), metadata = mapOf("role" to role.name, "emailDigest" to Hashing.sha256Hex(normalized).take(16))))
        return InvitationCreated(InvitationView(id, normalized, role.name, "PENDING", expires, clock.instant()))
    }

    @Transactional(readOnly = true)
    fun listInvitations(orgId: UUID): List<InvitationView> {
        guard.require(orgId, Permission.MEMBER_MANAGE)
        return jdbc.sql(
            """
            SELECT id, email_normalized, role, CASE WHEN status = 'PENDING' AND expires_at <= now() THEN 'EXPIRED' ELSE status END, expires_at, created_at
            FROM organization_invitation WHERE organization_id = :org ORDER BY created_at DESC LIMIT 500
            """.trimIndent(),
        ).param("org", orgId).query { rs, _ ->
            InvitationView(rs.getObject(1, UUID::class.java), rs.getString(2), rs.getString(3), rs.getString(4), rs.getTimestamp(5).toInstant(), rs.getTimestamp(6).toInstant())
        }.list()
    }

    @Transactional
    fun revokeInvitation(orgId: UUID, invitationId: UUID) {
        val access = guard.require(orgId, Permission.MEMBER_MANAGE)
        val n = jdbc.sql("UPDATE organization_invitation SET status = 'REVOKED', updated_at = now() WHERE id = :id AND organization_id = :org AND status = 'PENDING'")
            .param("id", invitationId).param("org", orgId).update()
        if (n == 0) throw NotFoundException("Invitation not found")
        audit.record(AuditEntry("organization.invitation.revoked", actorUserId = access.userId, organizationId = orgId, objectType = "invitation", objectId = invitationId.toString()))
    }

    /** The authenticated user must own the invited email address (verified at registration). */
    @Transactional
    fun accept(rawToken: String): UUID {
        val user = CurrentUser.get()
        data class Inv(val id: UUID, val orgId: UUID, val email: String, val role: String)
        val inv = jdbc.sql(
            """
            SELECT i.id, i.organization_id, i.email_normalized, i.role FROM organization_invitation i
            JOIN organization o ON o.id = i.organization_id AND o.status = 'ACTIVE'
            WHERE i.token_hash = :h AND i.status = 'PENDING' AND i.expires_at > now() FOR UPDATE OF i
            """.trimIndent(),
        ).param("h", Hashing.sha256(rawToken)).query { rs, _ -> Inv(rs.getObject(1, UUID::class.java), rs.getObject(2, UUID::class.java), rs.getString(3), rs.getString(4)) }
            .optional().orElse(null) ?: throw ValidationException("The invitation is invalid or expired", code = "INVALID_TOKEN")
        val myEmail = jdbc.sql("SELECT email_normalized FROM app_user WHERE id = :u").param("u", user.userId).query(String::class.java).single()
        if (myEmail != inv.email) throw ForbiddenException("This invitation was sent to another email address", "INVITATION_EMAIL_MISMATCH")
        val inserted = jdbc.sql(
            """
            INSERT INTO organization_member (id, organization_id, user_id, role, status) VALUES (:id, :org, :u, :role, 'ACTIVE')
            ON CONFLICT (organization_id, user_id) WHERE status = 'ACTIVE' DO NOTHING
            """.trimIndent(),
        ).param("id", UUID.randomUUID()).param("org", inv.orgId).param("u", user.userId).param("role", inv.role).update()
        if (inserted == 0) throw ConflictException("You are already a member of this organization", "ALREADY_MEMBER")
        jdbc.sql("UPDATE organization_invitation SET status = 'ACCEPTED', accepted_by = :u, updated_at = now() WHERE id = :id")
            .param("u", user.userId).param("id", inv.id).update()
        audit.record(AuditEntry("organization.member.joined", actorUserId = user.userId, organizationId = inv.orgId, objectType = "member",
            objectId = user.userId.toString(), metadata = mapOf("role" to inv.role, "invitationId" to inv.id.toString())))
        product.record(ProductEvent.MEMBER_JOINED, inv.orgId, user.userId)
        return inv.orgId
    }

    @Transactional
    fun changeRole(orgId: UUID, targetUserId: UUID, newRole: Role) {
        val access = guard.require(orgId, Permission.MEMBER_MANAGE)
        lockOrganization(orgId)
        if (targetUserId == access.userId) throw ForbiddenException("You cannot change your own role", "SELF_ROLE_CHANGE")
        val target = activeMember(orgId, targetUserId) ?: throw NotFoundException("Member not found")
        requireCanManage(access, target.second)
        requireCanGrant(access, newRole)
        if (target.second == Role.OWNER && newRole != Role.OWNER) requireAnotherOwner(orgId)
        jdbc.sql("UPDATE organization_member SET role = :r, version = version + 1 WHERE id = :id").param("r", newRole.name).param("id", target.first).update()
        audit.record(AuditEntry("organization.member.role_changed", actorUserId = access.userId, organizationId = orgId, objectType = "member",
            objectId = targetUserId.toString(), metadata = mapOf("from" to target.second.name, "to" to newRole.name)))
    }

    /** Revocation keeps the membership row (history) and takes effect on the next request. */
    @Transactional
    fun revoke(orgId: UUID, targetUserId: UUID) {
        val user = CurrentUser.get()
        val leavingSelf = targetUserId == user.userId
        val access = if (leavingSelf) guard.require(orgId, Permission.ORG_READ) else guard.require(orgId, Permission.MEMBER_MANAGE)
        lockOrganization(orgId)
        val target = activeMember(orgId, targetUserId) ?: throw NotFoundException("Member not found")
        if (!leavingSelf) requireCanManage(access, target.second)
        if (target.second == Role.OWNER) requireAnotherOwner(orgId)
        jdbc.sql("UPDATE organization_member SET status = 'REVOKED', revoked_at = now(), revoked_by = :by, version = version + 1 WHERE id = :id")
            .param("by", access.userId).param("id", target.first).update()
        audit.record(AuditEntry(if (leavingSelf) "organization.member.left" else "organization.member.revoked", actorUserId = access.userId,
            organizationId = orgId, objectType = "member", objectId = targetUserId.toString(), metadata = mapOf("role" to target.second.name)))
    }

    private fun lockOrganization(orgId: UUID) {
        jdbc.sql("SELECT id FROM organization WHERE id = :id FOR UPDATE").param("id", orgId).query(UUID::class.java).optional()
    }

    private fun activeMember(orgId: UUID, userId: UUID): Pair<UUID, Role>? = jdbc.sql(
        "SELECT id, role FROM organization_member WHERE organization_id = :org AND user_id = :u AND status = 'ACTIVE' FOR UPDATE",
    ).param("org", orgId).param("u", userId).query { rs, _ -> rs.getObject(1, UUID::class.java) to Role.valueOf(rs.getString(2)) }.optional().orElse(null)

    private fun requireAnotherOwner(orgId: UUID) {
        val owners = jdbc.sql("SELECT count(*) FROM organization_member WHERE organization_id = :org AND role = 'OWNER' AND status = 'ACTIVE'")
            .param("org", orgId).query(Long::class.java).single()
        if (owners <= 1) throw BusinessRuleException("An organization must keep at least one owner", "LAST_OWNER")
    }

    private fun requireCanGrant(access: OrgAccess, role: Role) {
        if (role == Role.OWNER && access.role != Role.OWNER) throw ForbiddenException("Only an owner can grant the owner role", "ROLE_ESCALATION")
        if (role.rank > access.role.rank) throw ForbiddenException("You cannot grant a role above your own", "ROLE_ESCALATION")
    }

    private fun requireCanManage(access: OrgAccess, targetRole: Role) {
        if (targetRole == Role.OWNER && access.role != Role.OWNER) throw ForbiddenException("Only an owner can manage an owner", "ROLE_ESCALATION")
        if (targetRole.rank > access.role.rank) throw ForbiddenException("You cannot manage a member ranked above you", "ROLE_ESCALATION")
    }
}
