package com.fincore.privacy.application

import com.fincore.productintel.UsageConsentService
import com.fincore.audit.application.AuditEntry
import com.fincore.audit.application.AuditOutcome
import com.fincore.audit.application.AuditService
import com.fincore.identity.application.MfaService
import com.fincore.identity.infrastructure.PasswordHasher
import com.fincore.identity.infrastructure.UserRepository
import com.fincore.notifications.EmailOutbox
import com.fincore.notifications.EmailTemplate
import com.fincore.shared.domain.BusinessRuleException
import com.fincore.shared.domain.NotFoundException
import com.fincore.shared.domain.ValidationException
import com.fincore.shared.security.RateLimiter
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.security.SecureRandom
import java.time.Instant
import java.time.OffsetDateTime
import java.util.Base64
import java.util.UUID

data class PersonalDataExport(
    val exportedAt: Instant,
    val profile: Map<String, Any?>,
    val sessions: List<Map<String, Any?>>,
    val memberships: List<Map<String, Any?>>,
    val invitationsReceived: List<Map<String, Any?>>,
    val apiKeys: List<Map<String, Any?>>,
    val comments: List<Map<String, Any?>>,
    val pushDevices: List<Map<String, Any?>>,
    val supportRequests: List<Map<String, Any?>>,
    /** Reminders, reminder choices, answers to "was this useful?" and the choice about usage measurement with its events. */
    val guidance: Map<String, Any?>,
    /** The person's own space (ADR-0024): their accounts, operations, transfers and declared balances. Null if never opened. */
    val personalSpace: Map<String, Any?>? = null,
    val auditTrail: List<Map<String, Any?>>,
    /** True when [auditTrail] holds only the most recent [AUDIT_LIMIT] events. */
    val auditTrailTruncated: Boolean,
    val notes: List<String>,
) {
    companion object {
        const val AUDIT_LIMIT = 10_000
        const val PERSONAL_TRANSACTION_LIMIT = 100_000
    }
}

data class ClosureResult(val closedAt: Instant, val membershipsEnded: Int, val apiKeysRevoked: Int)

/**
 * Data subject rights for the person behind a session (ADR-0019): access/portability (export) and erasure of their
 * identity (account closure). Accounting records they created belong to their organizations (the controllers) and
 * stay, pointing to an anonymised account. Runs without tenant context: it reads across the user's organizations.
 */
@Service
class PrivacyService(
    private val jdbc: JdbcClient,
    private val users: UserRepository,
    private val hasher: PasswordHasher,
    private val mfa: MfaService,
    private val emails: EmailOutbox,
    private val audit: AuditService,
    private val rateLimiter: RateLimiter,
    private val usage: UsageConsentService,
) {
    private fun rows(sql: String, userId: UUID, vararg extra: Pair<String, Any?>): List<Map<String, Any?>> {
        var q = jdbc.sql(sql).param("u", userId)
        extra.forEach { (k, v) -> q = q.param(k, v) }
        return q.query { rs, _ ->
            val md = rs.metaData
            (1..md.columnCount).associate { i ->
                val v = rs.getObject(i)
                md.getColumnLabel(i) to when (v) {
                    is OffsetDateTime -> v.toInstant()
                    is java.sql.Timestamp -> v.toInstant()
                    is java.sql.Date -> v.toLocalDate()
                    else -> v
                }
            }
        }.list()
    }

    // Not read-only: the export writes its own audit event in the same transaction.
    @Transactional
    fun export(userId: UUID): PersonalDataExport {
        rateLimiter.check("password-reset", "export:$userId")
        val profile = rows(
            """SELECT u.id, u.email, u.first_name AS "firstName", u.last_name AS "lastName", u.phone, u.status,
                      u.email_verified_at AS "emailVerifiedAt", u.password_changed_at AS "passwordChangedAt", u.created_at AS "createdAt",
                      EXISTS (SELECT 1 FROM mfa_totp_factor f WHERE f.user_id = u.id AND f.status = 'ACTIVE') AS "mfaEnabled"
               FROM app_user u WHERE u.id = :u""", userId,
        ).singleOrNull() ?: throw NotFoundException()
        val auditTrail = rows(
            """SELECT occurred_at AS "occurredAt", action, organization_id AS "organizationId", object_type AS "objectType",
                      object_id AS "objectId", outcome, ip_address AS "ipAddress", request_id AS "requestId"
               FROM audit_event WHERE actor_user_id = :u ORDER BY occurred_at DESC LIMIT :lim""",
            userId, "lim" to PersonalDataExport.AUDIT_LIMIT + 1,
        )
        val result = PersonalDataExport(
            exportedAt = Instant.now(),
            profile = profile,
            sessions = rows(
                """SELECT created_at AS "createdAt", last_seen_at AS "lastSeenAt", expires_at AS "expiresAt", revoked_at AS "revokedAt",
                          revoke_reason AS "revokeReason", ip_address AS "ipAddress", user_agent AS "userAgent"
                   FROM user_session WHERE user_id = :u ORDER BY created_at DESC""", userId),
            memberships = rows(
                """SELECT m.organization_id AS "organizationId", o.legal_name AS "organizationName", m.role, m.status,
                          m.joined_at AS "joinedAt", m.revoked_at AS "revokedAt"
                   FROM organization_member m JOIN organization o ON o.id = m.organization_id WHERE m.user_id = :u ORDER BY m.joined_at""", userId),
            invitationsReceived = rows(
                """SELECT i.organization_id AS "organizationId", i.role, i.status, i.created_at AS "createdAt", i.expires_at AS "expiresAt"
                   FROM organization_invitation i JOIN app_user u ON u.id = :u
                   WHERE i.email_normalized = u.email_normalized OR i.accepted_by = u.id ORDER BY i.created_at""", userId),
            apiKeys = rows(
                """SELECT id, organization_id AS "organizationId", name, token_prefix AS "tokenPrefix", scopes::text AS scopes,
                          created_at AS "createdAt", expires_at AS "expiresAt", last_used_at AS "lastUsedAt", revoked_at AS "revokedAt"
                   FROM api_key WHERE created_by = :u ORDER BY created_at""", userId),
            comments = rows(
                """SELECT organization_id AS "organizationId", transaction_id AS "transactionId", body, created_at AS "createdAt"
                   FROM transaction_comment WHERE author_id = :u ORDER BY created_at""", userId),
            pushDevices = rows(
                """SELECT platform, created_at AS "createdAt", last_registered_at AS "lastRegisteredAt"
                   FROM push_device WHERE user_id = :u ORDER BY created_at""", userId),
            supportRequests = rows(
                """SELECT reference, category, subject, message, page, status, created_at AS "createdAt"
                   FROM support_request WHERE user_id = :u ORDER BY created_at""", userId),
            guidance = mapOf(
                "usageMeasurement" to usage.get(userId),
                "usageEvents" to usage.eventsOf(userId),
                "notificationPreferences" to rows(
                    """SELECT kind, in_app AS "inApp", email, updated_at AS "updatedAt" FROM notification_preference WHERE user_id = :u ORDER BY kind""", userId),
                "notifications" to rows(
                    """SELECT organization_id AS "organizationId", kind, period, emailed, created_at AS "createdAt", read_at AS "readAt"
                       FROM notification WHERE user_id = :u ORDER BY created_at""", userId),
                "insightFeedback" to rows(
                    """SELECT organization_id AS "organizationId", insight, period, useful, answered_at AS "answeredAt"
                       FROM insight_feedback WHERE user_id = :u ORDER BY answered_at""", userId),
            ),
            personalSpace = personalSpace(userId),
            auditTrail = auditTrail.take(PersonalDataExport.AUDIT_LIMIT),
            auditTrailTruncated = auditTrail.size > PersonalDataExport.AUDIT_LIMIT,
            notes = listOf(
                "Financial records you created inside organizations (imports, transactions, expenses, matches) belong to those organizations and are available from them.",
                "Your personal space is yours alone: its accounts, operations, transfers and declared balances are included here and erased when you close your account.",
                "Secrets are never exported: password and token hashes, MFA secret and recovery codes.",
                "Push notification tokens are routing identifiers of your devices; they are listed by platform and date only.",
            ),
        )
        audit.record(AuditEntry("user.data_exported", actorUserId = userId, objectType = "user", objectId = userId.toString()))
        return result
    }

    private fun personalSpaceId(userId: UUID): UUID? = jdbc.sql("SELECT id FROM organization WHERE kind = 'PERSONAL' AND created_by = :u")
        .param("u", userId).query(UUID::class.java).optional().orElse(null)

    private fun personalSpace(userId: UUID): Map<String, Any?>? {
        val space = personalSpaceId(userId) ?: return null
        val transactions = rows(
            """SELECT t.id, t.account_id AS "accountId", t.origin, t.booking_date AS "bookingDate", t.value_date AS "valueDate",
                      t.amount_minor AS "amountMinor", t.currency, t.description, t.transaction_type AS "transactionType",
                      c.name AS category, t.internal_reference AS "reference", t.excluded_at AS "excludedAt", t.exclusion_reason AS "exclusionReason",
                      t.corrects_transaction_id AS "correctsTransactionId", t.cancelled_at AS "cancelledAt",
                      t.cancellation_reason AS "cancellationReason", t.created_at AS "createdAt"
               FROM financial_transaction t LEFT JOIN transaction_category c ON c.id = t.category_id
               WHERE t.organization_id = :s ORDER BY t.booking_date, t.id LIMIT :lim""",
            userId, "s" to space, "lim" to PersonalDataExport.PERSONAL_TRANSACTION_LIMIT + 1,
        )
        return mapOf(
            "id" to space,
            "accounts" to rows(
                """SELECT a.id, a.name, s.type AS "sourceType", s.name AS "sourceName", a.currency, a.identifier_last4 AS "identifierLast4",
                          a.created_at AS "createdAt", a.archived_at AS "archivedAt"
                   FROM financial_account a JOIN financial_source s ON s.id = a.source_id WHERE a.organization_id = :s ORDER BY a.created_at""",
                userId, "s" to space),
            "transactions" to transactions.take(PersonalDataExport.PERSONAL_TRANSACTION_LIMIT),
            "transactionsTruncated" to (transactions.size > PersonalDataExport.PERSONAL_TRANSACTION_LIMIT),
            "transfers" to rows(
                """SELECT id, outgoing_transaction_id AS "outgoingTransactionId", incoming_transaction_id AS "incomingTransactionId", created_at AS "createdAt",
                          cancelled_at AS "cancelledAt", cancellation_reason AS "cancellationReason", replaces_transfer_id AS "replacesTransferId"
                   FROM transfer WHERE organization_id = :s ORDER BY created_at""", userId, "s" to space),
            "balanceDeclarations" to rows(
                """SELECT account_id AS "accountId", balance_minor AS "balanceMinor", currency, as_of_date AS "asOfDate", note,
                          declared_at AS "declaredAt", withdrawn_at AS "withdrawnAt"
                   FROM balance_declaration WHERE organization_id = :s ORDER BY declared_at""", userId, "s" to space),
        )
    }

    @Transactional
    fun close(userId: UUID, password: String, code: String?, ip: String?): ClosureResult {
        rateLimiter.check("auth", "close:$userId")
        val user = jdbc.sql("SELECT id FROM app_user WHERE id = :u AND status = 'ACTIVE' FOR UPDATE").param("u", userId)
            .query(UUID::class.java).optional().orElseThrow { NotFoundException() }
            .let { users.findById(it)!! }
        if (!hasher.matches(password, user.passwordHash)) {
            audit.recordIndependent(AuditEntry("user.account_close_denied", AuditOutcome.DENIED, actorUserId = userId,
                objectType = "user", objectId = userId.toString(), metadata = mapOf("reason" to "invalid_password"), ipAddress = ip))
            throw ValidationException("Current password is incorrect", code = "INVALID_CREDENTIALS")
        }
        mfa.requireSecondFactorIfEnabled(userId, code)

        // Lock every organization the user belongs to (stable order: no deadlock with concurrent member changes),
        // then refuse if the user is the last owner of any of them: an organization must never be left ownerless.
        val orgs = jdbc.sql(
            """SELECT o.id FROM organization o JOIN organization_member m ON m.organization_id = o.id
               WHERE m.user_id = :u AND m.status = 'ACTIVE' ORDER BY o.id FOR UPDATE OF o""",
        ).param("u", userId).query(UUID::class.java).list()
        val soleOwnerOf = jdbc.sql(
            """SELECT m.organization_id FROM organization_member m
               JOIN organization o ON o.id = m.organization_id AND o.kind = 'BUSINESS'
               WHERE m.user_id = :u AND m.status = 'ACTIVE' AND m.role = 'OWNER'
                 AND NOT EXISTS (SELECT 1 FROM organization_member o2 WHERE o2.organization_id = m.organization_id
                                 AND o2.role = 'OWNER' AND o2.status = 'ACTIVE' AND o2.user_id <> m.user_id)
               ORDER BY m.organization_id""",
        ).param("u", userId).query(UUID::class.java).list()
        if (soleOwnerOf.isNotEmpty()) {
            throw BusinessRuleException(
                "You are the only owner of ${soleOwnerOf.size} organization(s) (${soleOwnerOf.joinToString()}); transfer ownership first",
                "LAST_OWNER",
            )
        }

        val ended = jdbc.sql(
            """UPDATE organization_member SET status = 'REVOKED', revoked_at = now(), revoked_by = :u, version = version + 1
               WHERE user_id = :u AND status = 'ACTIVE'
                 AND organization_id IN (SELECT id FROM organization WHERE kind = 'BUSINESS') RETURNING organization_id, role""",
        ).param("u", userId).query { rs, _ -> rs.getObject(1, UUID::class.java) to rs.getString(2) }.list()
        ended.forEach { (orgId, role) ->
            audit.record(AuditEntry("organization.member.left", actorUserId = userId, organizationId = orgId, objectType = "member",
                objectId = userId.toString(), metadata = mapOf("role" to role, "reason" to "account_closed")))
        }
        val keys = jdbc.sql("UPDATE api_key SET revoked_at = now(), revoked_by = :u WHERE created_by = :u AND revoked_at IS NULL")
            .param("u", userId).update()
        jdbc.sql("UPDATE organization_invitation SET status = 'REVOKED', updated_at = now() WHERE invited_by = :u AND status = 'PENDING'")
            .param("u", userId).update()

        val anonymised = "closed+$userId@account.invalid"
        // Invitations addressed to the person carry their email: revoke pending ones and replace the address everywhere.
        jdbc.sql(
            """UPDATE organization_invitation SET status = CASE WHEN status = 'PENDING' THEN 'REVOKED' ELSE status END,
                      email_normalized = :anon, updated_at = now() WHERE email_normalized = :email""",
        ).param("anon", anonymised).param("email", user.emailNormalized).update()

        // Credentials and connection data (IP address, user agent).
        for (sql in listOf(
            "DELETE FROM access_token WHERE session_id IN (SELECT id FROM user_session WHERE user_id = :u)",
            "DELETE FROM refresh_token WHERE session_id IN (SELECT id FROM user_session WHERE user_id = :u)",
            "DELETE FROM user_session WHERE user_id = :u",
            "DELETE FROM mfa_recovery_code WHERE user_id = :u",
            "DELETE FROM mfa_totp_factor WHERE user_id = :u",
            "DELETE FROM mfa_challenge WHERE user_id = :u",
            "DELETE FROM one_time_token WHERE user_id = :u",
            // Help centre requests hold free text about the person: removed with the identity.
            "DELETE FROM support_request WHERE user_id = :u",
            "DELETE FROM notification WHERE user_id = :u",
            "DELETE FROM notification_preference WHERE user_id = :u",
            "DELETE FROM insight_feedback WHERE user_id = :u",
            "DELETE FROM first_steps_dismissal WHERE user_id = :u",
        )) jdbc.sql(sql).param("u", userId).update()
        usage.erase(userId)

        val unusable = hasher.hash(Base64.getEncoder().encodeToString(ByteArray(32).also { SecureRandom().nextBytes(it) }))
        val closedAt = jdbc.sql(
            """UPDATE app_user SET email = :anon, email_normalized = :anon, first_name = 'Compte', last_name = 'ferme', phone = NULL,
                      password_hash = :pw, status = 'CLOSED', closed_at = now(), failed_login_count = 0, locked_until = NULL, updated_at = now()
               WHERE id = :u RETURNING closed_at""",
        ).param("anon", anonymised).param("pw", unusable).param("u", userId).query(OffsetDateTime::class.java).single()!!.toInstant()

        // The personal space belongs to this person alone: it is erased with the account, never left behind (ADR-0024).
        // The purge function is the only path the database accepts for deleting its operations and declarations, and it
        // refuses unless the owner's account is already CLOSED (just above, same transaction): closure is its only caller.
        val personal = personalSpaceId(userId)
        if (personal != null) {
            jdbc.sql("SELECT purge_personal_space(:s)").param("s", personal).query { _, _ -> 1 }.list()
            audit.record(AuditEntry("personal_space.erased", actorUserId = userId, organizationId = personal, objectType = "organization",
                objectId = personal.toString(), metadata = mapOf("reason" to "account_closed")))
        }

        // Sent to the former address through the outbox (payload scrubbed after delivery, row purged by retention).
        emails.enqueue(user.email, EmailTemplate.ACCOUNT_CLOSED)
        audit.record(AuditEntry("user.account_closed", actorUserId = userId, objectType = "user", objectId = userId.toString(),
            metadata = mapOf("membershipsEnded" to ended.size, "apiKeysRevoked" to keys), ipAddress = ip))
        return ClosureResult(closedAt, ended.size, keys)
    }
}
