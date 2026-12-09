package com.fincore.identity.application

import com.fincore.audit.application.AuditEntry
import com.fincore.audit.application.AuditOutcome
import com.fincore.audit.application.AuditService
import com.fincore.identity.domain.Base32
import com.fincore.identity.domain.Totp
import com.fincore.identity.infrastructure.PasswordHasher
import com.fincore.identity.infrastructure.UserRepository
import com.fincore.notifications.EmailOutbox
import com.fincore.notifications.EmailTemplate
import com.fincore.shared.domain.ConflictException
import com.fincore.shared.domain.NotFoundException
import com.fincore.shared.domain.UnauthorizedException
import com.fincore.shared.domain.ValidationException
import com.fincore.shared.infrastructure.FieldEncryptor
import com.fincore.shared.infrastructure.Hashing
import com.fincore.shared.infrastructure.TokenGenerator
import com.fincore.shared.security.ClientInfo
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Propagation
import org.springframework.transaction.annotation.Transactional
import org.springframework.transaction.support.TransactionTemplate
import java.net.URLEncoder
import java.sql.Timestamp
import java.time.Clock
import java.util.UUID

data class TotpEnrollment(val secret: String, val otpauthUri: String)

/**
 * TOTP second factor + single-use recovery codes.
 * Seeds are AES-GCM encrypted at rest; recovery codes are stored as SHA-256 digests.
 * TOTP replay is prevented by persisting the last accepted time step (compare-and-set).
 */
@Service
class MfaService(
    private val jdbc: JdbcClient,
    private val encryptor: FieldEncryptor,
    private val tokens: TokenGenerator,
    private val users: UserRepository,
    private val hasher: PasswordHasher,
    private val emails: EmailOutbox,
    private val audit: AuditService,
    private val props: IdentityProperties,
    private val clock: Clock,
    private val transactionTemplate: TransactionTemplate,
) {
    fun isActive(userId: UUID): Boolean =
        jdbc.sql("SELECT count(*) FROM mfa_totp_factor WHERE user_id = :u AND status = 'ACTIVE'").param("u", userId).query(Long::class.java).single() > 0

    @Transactional
    fun enroll(userId: UUID): TotpEnrollment {
        if (isActive(userId)) throw ConflictException("Two-factor authentication is already enabled", "MFA_ALREADY_ENABLED")
        val user = users.findById(userId) ?: throw NotFoundException()
        val secret = tokens.randomBytes(20)
        jdbc.sql(
            """
            INSERT INTO mfa_totp_factor (user_id, secret_encrypted, status) VALUES (:u, :s, 'PENDING')
            ON CONFLICT (user_id) DO UPDATE SET secret_encrypted = EXCLUDED.secret_encrypted, created_at = now(), last_used_step = 0
            WHERE mfa_totp_factor.status = 'PENDING'
            """.trimIndent(),
        ).param("u", userId).param("s", encryptor.encrypt(secret, secretContext(userId))).update()
        // The secret itself never reaches the audit log; only the fact that a (pending) factor was (re)issued.
        audit.record(AuditEntry("auth.mfa.enrollment_started", actorUserId = userId, objectType = "user", objectId = userId.toString()))
        val b32 = Base32.encode(secret)
        val issuer = URLEncoder.encode(props.totpIssuer, Charsets.UTF_8)
        val label = URLEncoder.encode("${props.totpIssuer}:${user.email}", Charsets.UTF_8)
        return TotpEnrollment(b32, "otpauth://totp/$label?secret=$b32&issuer=$issuer&algorithm=SHA1&digits=6&period=30")
    }

    /** Activates the pending factor and returns freshly generated recovery codes (shown once). */
    @Transactional
    fun activate(userId: UUID, sessionId: UUID, code: String, client: ClientInfo): List<String> {
        val factor = loadFactor(userId, forUpdate = true)
        if (factor == null || factor.status != "PENDING") throw ConflictException("No pending enrollment", "MFA_NOT_PENDING")
        val step = Totp.verify(factor.secret, code, clock.instant().epochSecond, factor.lastUsedStep)
            ?: throw ValidationException("Invalid verification code", code = "INVALID_MFA_CODE")
        jdbc.sql("UPDATE mfa_totp_factor SET status = 'ACTIVE', activated_at = now(), last_used_step = :s WHERE user_id = :u")
            .param("s", step).param("u", userId).update()
        jdbc.sql("UPDATE user_session SET mfa_verified = true WHERE id = :id").param("id", sessionId).update()
        val codes = replaceRecoveryCodes(userId)
        users.findById(userId)?.let { emails.enqueue(it.email, EmailTemplate.MFA_CHANGED, mapOf("change" to "enabled")) }
        audit.record(AuditEntry("auth.mfa.enabled", actorUserId = userId, objectType = "user", objectId = userId.toString(), ipAddress = client.ip))
        return codes
    }

    @Transactional
    fun disable(userId: UUID, password: String, code: String, client: ClientInfo) {
        val user = users.findById(userId) ?: throw NotFoundException()
        if (!hasher.matches(password, user.passwordHash)) throw ValidationException("Current password is incorrect", code = "INVALID_CREDENTIALS")
        requireValidTotp(userId, code)
        jdbc.sql("DELETE FROM mfa_recovery_code WHERE user_id = :u").param("u", userId).update()
        jdbc.sql("DELETE FROM mfa_totp_factor WHERE user_id = :u").param("u", userId).update()
        emails.enqueue(user.email, EmailTemplate.MFA_CHANGED, mapOf("change" to "disabled"))
        audit.record(AuditEntry("auth.mfa.disabled", actorUserId = userId, objectType = "user", objectId = userId.toString(), ipAddress = client.ip))
    }

    @Transactional
    fun regenerateRecoveryCodes(userId: UUID, code: String, client: ClientInfo): List<String> {
        requireValidTotp(userId, code)
        val codes = replaceRecoveryCodes(userId)
        audit.record(AuditEntry("auth.mfa.recovery_codes_regenerated", actorUserId = userId, objectType = "user", objectId = userId.toString(), ipAddress = client.ip))
        return codes
    }

    @Transactional(propagation = Propagation.MANDATORY)
    fun createChallenge(userId: UUID, client: ClientInfo): LoginResult.MfaRequired {
        val raw = tokens.token("fcm_")
        val expires = clock.instant().plus(props.mfaChallengeTtl)
        jdbc.sql("INSERT INTO mfa_challenge (token_hash, user_id, expires_at, ip_address, user_agent) VALUES (:h, :u, :e, :ip, :ua)")
            .param("h", Hashing.sha256(raw)).param("u", userId).param("e", Timestamp.from(expires))
            .param("ip", client.ip).param("ua", client.userAgent).update()
        return LoginResult.MfaRequired(raw, expires)
    }

    private sealed interface ChallengeOutcome {
        data class Ok(val userId: UUID) : ChallengeOutcome
        data class Failed(val code: String, val message: String) : ChallengeOutcome
    }

    /**
     * Validates the challenge + second factor. Failed attempts are COMMITTED (attempt counter)
     * before the 401 is raised; a challenge allows at most [IdentityProperties.mfaChallengeMaxAttempts] tries.
     */
    fun completeChallenge(mfaToken: String, code: String?, recoveryCode: String?, client: ClientInfo): UUID {
        if ((code == null) == (recoveryCode == null)) throw ValidationException("Provide exactly one of code or recoveryCode")
        val outcome = transactionTemplate.execute { completeChallengeInTx(mfaToken, code, recoveryCode, client) }!!
        return when (outcome) {
            is ChallengeOutcome.Ok -> outcome.userId
            is ChallengeOutcome.Failed -> throw UnauthorizedException(outcome.message, outcome.code)
        }
    }

    private fun completeChallengeInTx(mfaToken: String, code: String?, recoveryCode: String?, client: ClientInfo): ChallengeOutcome {
        val hash = Hashing.sha256(mfaToken)
        data class Ch(val userId: UUID, val attempts: Int, val valid: Boolean)
        val ch = jdbc.sql(
            "SELECT user_id, attempts, (consumed_at IS NULL AND expires_at > now()) AS valid FROM mfa_challenge WHERE token_hash = :h FOR UPDATE",
        ).param("h", hash).query { rs, _ -> Ch(rs.getObject(1, UUID::class.java), rs.getInt(2), rs.getBoolean(3)) }.optional().orElse(null)
        if (ch == null || !ch.valid || ch.attempts >= props.mfaChallengeMaxAttempts) {
            return ChallengeOutcome.Failed("INVALID_MFA_CHALLENGE", "The sign-in challenge is invalid or expired")
        }
        val ok = if (code != null) consumeTotp(ch.userId, code) else consumeRecoveryCode(ch.userId, recoveryCode!!)
        if (!ok) {
            jdbc.sql("UPDATE mfa_challenge SET attempts = attempts + 1 WHERE token_hash = :h").param("h", hash).update()
            audit.record(AuditEntry("auth.mfa.failed", AuditOutcome.FAILURE, actorUserId = ch.userId, objectType = "user",
                objectId = ch.userId.toString(), metadata = mapOf("method" to if (code != null) "totp" else "recovery"), ipAddress = client.ip))
            return ChallengeOutcome.Failed("INVALID_MFA_CODE", "Invalid verification code")
        }
        jdbc.sql("UPDATE mfa_challenge SET consumed_at = now() WHERE token_hash = :h").param("h", hash).update()
        if (recoveryCode != null) {
            audit.record(AuditEntry("auth.mfa.recovery_code_used", actorUserId = ch.userId, objectType = "user", objectId = ch.userId.toString(), ipAddress = client.ip))
        }
        return ChallengeOutcome.Ok(ch.userId)
    }

    /**
     * Step-up check for sensitive self-service operations (e.g. account closure): when the user has an active factor,
     * a valid, not yet used code is required. Must run inside the caller's transaction.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    fun requireSecondFactorIfEnabled(userId: UUID, code: String?) {
        if (!isActive(userId)) return
        if (code.isNullOrBlank()) throw ValidationException("A verification code is required", code = "MFA_CODE_REQUIRED")
        requireValidTotp(userId, code)
    }

    private fun requireValidTotp(userId: UUID, code: String) {
        if (!consumeTotp(userId, code)) throw ValidationException("Invalid verification code", code = "INVALID_MFA_CODE")
    }

    /** Compare-and-set on last_used_step: a code can be accepted once, even under concurrency. */
    private fun consumeTotp(userId: UUID, code: String): Boolean {
        val factor = loadFactor(userId, forUpdate = true) ?: return false
        if (factor.status != "ACTIVE") return false
        val step = Totp.verify(factor.secret, code.trim(), clock.instant().epochSecond, factor.lastUsedStep) ?: return false
        return jdbc.sql("UPDATE mfa_totp_factor SET last_used_step = :s WHERE user_id = :u AND last_used_step < :s")
            .param("s", step).param("u", userId).update() == 1
    }

    private fun consumeRecoveryCode(userId: UUID, code: String): Boolean {
        val normalized = code.trim().uppercase().replace(" ", "")
        return jdbc.sql("UPDATE mfa_recovery_code SET used_at = now() WHERE user_id = :u AND code_hash = :h AND used_at IS NULL")
            .param("u", userId).param("h", Hashing.sha256(normalized)).update() == 1
    }

    private fun replaceRecoveryCodes(userId: UUID): List<String> {
        jdbc.sql("DELETE FROM mfa_recovery_code WHERE user_id = :u").param("u", userId).update()
        val codes = (1..props.recoveryCodeCount).map { tokens.recoveryCode() }.distinct()
        codes.forEach {
            jdbc.sql("INSERT INTO mfa_recovery_code (id, user_id, code_hash) VALUES (:id, :u, :h)")
                .param("id", UUID.randomUUID()).param("u", userId).param("h", Hashing.sha256(it)).update()
        }
        return codes
    }

    private data class Factor(val secret: ByteArray, val status: String, val lastUsedStep: Long)

    private fun loadFactor(userId: UUID, forUpdate: Boolean): Factor? = jdbc.sql(
        "SELECT secret_encrypted, status, last_used_step FROM mfa_totp_factor WHERE user_id = :u" + if (forUpdate) " FOR UPDATE" else "",
    ).param("u", userId).query { rs, _ -> Factor(encryptor.decrypt(rs.getBytes(1), secretContext(userId)), rs.getString(2), rs.getLong(3)) }.optional().orElse(null)

    companion object {
        /** Encryption context of a TOTP seed: the ciphertext is valid only in this user's row (ADR-0021). */
        fun secretContext(userId: UUID) = "mfa_totp_factor.secret_encrypted:$userId"
    }
}
