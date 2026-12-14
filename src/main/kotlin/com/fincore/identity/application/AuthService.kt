package com.fincore.identity.application

import com.fincore.audit.application.AuditEntry
import com.fincore.audit.application.AuditOutcome
import com.fincore.audit.application.AuditService
import com.fincore.identity.domain.EmailAddress
import com.fincore.identity.domain.PasswordPolicy
import com.fincore.identity.infrastructure.PasswordHasher
import com.fincore.identity.infrastructure.UserRecord
import com.fincore.identity.infrastructure.UserRepository
import com.fincore.shared.infrastructure.PersonalFeature
import com.fincore.notifications.EmailOutbox
import com.fincore.notifications.EmailTemplate
import com.fincore.shared.domain.ForbiddenException
import com.fincore.shared.domain.NotFoundException
import com.fincore.shared.domain.UnauthorizedException
import com.fincore.shared.domain.ValidationException
import com.fincore.shared.infrastructure.Hashing
import com.fincore.shared.security.ClientInfo
import com.fincore.shared.security.RateLimiter
import io.micrometer.core.instrument.MeterRegistry
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import org.springframework.transaction.support.TransactionTemplate
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.UUID
import kotlin.math.pow

data class RegistrationCommand(val email: String, val password: String, val firstName: String, val lastName: String, val phone: String?)

sealed interface LoginResult {
    data class Authenticated(val tokens: TokenPair) : LoginResult
    data class MfaRequired(val mfaToken: String, val expiresAt: Instant) : LoginResult
}

data class UserProfile(val id: UUID, val email: String, val firstName: String, val lastName: String, val phone: String?,
                       val emailVerified: Boolean, val mfaEnabled: Boolean, val createdAt: Instant,
                       val features: UserFeatures = UserFeatures())

/** What this server offers the person; a client shows an entry point only when its flag is true (D3). */
data class UserFeatures(val personalSpace: Boolean = false)

@Service
class AuthService(
    private val users: UserRepository,
    private val hasher: PasswordHasher,
    private val sessions: SessionService,
    private val oneTime: OneTimeTokens,
    private val mfa: MfaService,
    private val emails: EmailOutbox,
    private val audit: AuditService,
    private val rateLimiter: RateLimiter,
    private val props: IdentityProperties,
    private val clock: Clock,
    private val meters: MeterRegistry,
    private val personalFeature: PersonalFeature,
    private val transactionTemplate: TransactionTemplate,
    @Qualifier("requiresNewTransactionTemplate") private val requiresNew: TransactionTemplate,
) {
    /**
     * Always completes the same way whether or not the email exists (no account enumeration).
     * An existing account owner receives an informational email instead.
     */
    fun register(cmd: RegistrationCommand, client: ClientInfo) {
        rateLimiter.check("register", client.ip)
        val email = EmailAddress.requireValid(cmd.email)
        val normalized = EmailAddress.normalize(email)
        PasswordPolicy.validate(cmd.password, normalized)
        val (first, last) = validNames(cmd.firstName, cmd.lastName)
        val phone = validPhone(cmd.phone)
        val hash = hasher.hash(cmd.password) // hashed before the existence check: equal timing on both paths
        transactionTemplate.executeWithoutResult {
            val id = UUID.randomUUID()
            if (users.insertIfAbsent(id, email, normalized, hash, first, last, phone)) {
                val token = oneTime.issue(id, TokenPurpose.EMAIL_VERIFICATION, props.emailVerificationTtl)
                emails.enqueue(email, EmailTemplate.VERIFY_EMAIL, mapOf("token" to token))
                audit.record(AuditEntry("auth.user.registered", actorUserId = id, objectType = "user", objectId = id.toString(), ipAddress = client.ip))
            } else {
                emails.enqueue(email, EmailTemplate.ACCOUNT_EXISTS)
                audit.record(AuditEntry("auth.user.registration_duplicate", AuditOutcome.FAILURE,
                    metadata = mapOf("emailDigest" to Hashing.sha256Hex(normalized).take(16)), ipAddress = client.ip))
            }
        }
    }

    @Transactional
    fun verifyEmail(token: String) {
        val userId = oneTime.consume(token, TokenPurpose.EMAIL_VERIFICATION)
            ?: throw ValidationException("The verification link is invalid or expired", code = "INVALID_TOKEN")
        users.markEmailVerified(userId)
        audit.record(AuditEntry("auth.email.verified", actorUserId = userId, objectType = "user", objectId = userId.toString()))
    }

    fun resendVerification(email: String, client: ClientInfo) {
        rateLimiter.check("password-reset", client.ip)
        val normalized = EmailAddress.normalize(email)
        rateLimiter.check("password-reset", "email:" + Hashing.sha256Hex(normalized))
        transactionTemplate.executeWithoutResult {
            val user = users.findByEmail(normalized)
            if (user != null && user.status == "PENDING_VERIFICATION") {
                val token = oneTime.issue(user.id, TokenPurpose.EMAIL_VERIFICATION, props.emailVerificationTtl)
                emails.enqueue(user.email, EmailTemplate.VERIFY_EMAIL, mapOf("token" to token))
                audit.record(AuditEntry("auth.email.verification_resent", actorUserId = user.id, objectType = "user", objectId = user.id.toString(), ipAddress = client.ip))
            }
        }
    }

    fun login(email: String, password: String, client: ClientInfo): LoginResult {
        rateLimiter.check("auth", client.ip)
        val normalized = EmailAddress.normalize(email)
        val user = users.findByEmail(normalized)
        if (user == null) {
            hasher.burnTime(password)
            loginFailed(null, normalized, "unknown_account", client)
        }
        val now = clock.instant()
        val locked = user.lockedUntil?.isAfter(now) == true
        val passwordOk = hasher.matches(password, user.passwordHash)
        if (locked) loginFailed(user, normalized, "account_locked", client)
        if (!passwordOk) {
            requiresNew.executeWithoutResult {
                val failures = users.incrementFailedLogins(user.id)
                if (failures >= props.maxFailedLogins) {
                    // Escalating lockout: base, 2x, 4x ... per additional block of failures, capped.
                    val blocks = (failures / props.maxFailedLogins) - 1
                    val duration = Duration.ofSeconds(
                        minOf(props.lockoutMax.seconds.toDouble(), props.lockoutBase.seconds * 2.0.pow(blocks)).toLong(),
                    )
                    users.lockUntil(user.id, now.plus(duration))
                    audit.record(AuditEntry("auth.account.locked", AuditOutcome.DENIED, actorUserId = user.id, objectType = "user",
                        objectId = user.id.toString(), metadata = mapOf("failures" to failures, "lockSeconds" to duration.seconds), ipAddress = client.ip))
                }
            }
            loginFailed(user, normalized, "bad_password", client)
        }
        if (user.status == "DISABLED") loginFailed(user, normalized, "account_disabled", client)
        if (user.status == "PENDING_VERIFICATION") {
            // The password was correct: disclosing this state does not enable enumeration.
            throw ForbiddenException("Email address not verified", "EMAIL_NOT_VERIFIED")
        }
        // Rehash before the transaction: a hash must never hold a database connection while it waits for the gate.
        val upgradedHash = if (hasher.needsRehash(user.passwordHash)) hasher.hash(password) else null
        return transactionTemplate.execute {
            users.resetFailedLogins(user.id)
            if (upgradedHash != null) users.updatePassword(user.id, upgradedHash)
            if (mfa.isActive(user.id)) {
                val challenge = mfa.createChallenge(user.id, client)
                audit.record(AuditEntry("auth.login.mfa_required", actorUserId = user.id, objectType = "user", objectId = user.id.toString(), ipAddress = client.ip))
                challenge
            } else {
                val pair = sessions.createSession(user.id, client, mfaVerified = false)
                audit.record(AuditEntry("auth.login.succeeded", actorUserId = user.id, objectType = "session", objectId = pair.sessionId.toString(), ipAddress = client.ip))
                LoginResult.Authenticated(pair)
            }
        }!!
    }

    private fun loginFailed(user: UserRecord?, normalized: String, reason: String, client: ClientInfo): Nothing {
        meters.counter("fincore.auth.login.failures", "reason", reason).increment()
        audit.recordIndependent(AuditEntry("auth.login.failed", AuditOutcome.FAILURE, actorUserId = user?.id,
            objectType = "user", objectId = user?.id?.toString(),
            metadata = mapOf("reason" to reason, "emailDigest" to Hashing.sha256Hex(normalized).take(16)), ipAddress = client.ip))
        throw UnauthorizedException("Invalid credentials or account temporarily locked", "INVALID_CREDENTIALS")
    }

    fun verifyMfa(mfaToken: String, code: String?, recoveryCode: String?, client: ClientInfo): TokenPair {
        rateLimiter.check("auth", client.ip)
        val userId = mfa.completeChallenge(mfaToken, code, recoveryCode, client)
        return transactionTemplate.execute {
            val pair = sessions.createSession(userId, client, mfaVerified = true)
            audit.record(AuditEntry("auth.login.succeeded", actorUserId = userId, objectType = "session", objectId = pair.sessionId.toString(),
                metadata = mapOf("mfa" to true), ipAddress = client.ip))
            pair
        }!!
    }

    @Transactional
    fun logout(userId: UUID, sessionId: UUID, client: ClientInfo) = sessions.revokeSession(userId, sessionId, "LOGOUT", client)

    fun requestPasswordReset(email: String, client: ClientInfo) {
        rateLimiter.check("password-reset", client.ip)
        val normalized = EmailAddress.normalize(email)
        rateLimiter.check("password-reset", "email:" + Hashing.sha256Hex(normalized))
        transactionTemplate.executeWithoutResult {
            val user = users.findByEmail(normalized)
            if (user != null && user.status == "ACTIVE") {
                val token = oneTime.issue(user.id, TokenPurpose.PASSWORD_RESET, props.passwordResetTtl)
                emails.enqueue(user.email, EmailTemplate.PASSWORD_RESET, mapOf("token" to token))
                audit.record(AuditEntry("auth.password.reset_requested", actorUserId = user.id, objectType = "user", objectId = user.id.toString(), ipAddress = client.ip))
            }
        }
    }

    fun confirmPasswordReset(token: String, newPassword: String, client: ClientInfo) {
        rateLimiter.check("password-reset", client.ip)
        transactionTemplate.executeWithoutResult {
            val userId = oneTime.consume(token, TokenPurpose.PASSWORD_RESET)
                ?: throw ValidationException("The reset link is invalid or expired", code = "INVALID_TOKEN")
            val user = users.findById(userId)!!
            PasswordPolicy.validate(newPassword, user.emailNormalized)
            users.updatePassword(userId, hasher.hash(newPassword))
            val revoked = sessions.revokeAllSessions(userId, "PASSWORD_RESET")
            emails.enqueue(user.email, EmailTemplate.PASSWORD_CHANGED)
            audit.record(AuditEntry("auth.password.reset_completed", actorUserId = userId, objectType = "user", objectId = userId.toString(),
                metadata = mapOf("revokedSessions" to revoked), ipAddress = client.ip))
        }
    }

    @Transactional
    fun changePassword(userId: UUID, currentSessionId: UUID, current: String, newPassword: String, client: ClientInfo) {
        val user = users.findById(userId) ?: throw NotFoundException()
        if (!hasher.matches(current, user.passwordHash)) throw ValidationException("Current password is incorrect", code = "INVALID_CREDENTIALS")
        PasswordPolicy.validate(newPassword, user.emailNormalized)
        if (current == newPassword) throw ValidationException("New password must differ from the current one", code = "WEAK_PASSWORD")
        users.updatePassword(userId, hasher.hash(newPassword))
        val revoked = sessions.revokeAllSessions(userId, "PASSWORD_CHANGED", except = currentSessionId)
        emails.enqueue(user.email, EmailTemplate.PASSWORD_CHANGED)
        audit.record(AuditEntry("auth.password.changed", actorUserId = userId, objectType = "user", objectId = userId.toString(),
            metadata = mapOf("revokedSessions" to revoked), ipAddress = client.ip))
    }

    /**
     * Rectification of the user's own name and phone (data subject right). The email address is not changed here:
     * it is the sign-in identifier and needs a verified change flow. The audit entry names the fields, never the values.
     */
    @Transactional
    fun updateProfile(userId: UUID, firstName: String, lastName: String, phone: String?, client: ClientInfo): UserProfile {
        val (first, last) = validNames(firstName, lastName)
        val newPhone = validPhone(phone)
        val current = users.findById(userId) ?: throw NotFoundException()
        val changed = buildList {
            if (current.firstName != first) add("firstName")
            if (current.lastName != last) add("lastName")
            if (current.phone != newPhone) add("phone")
        }
        if (changed.isNotEmpty()) {
            users.updateProfile(userId, first, last, newPhone)
            audit.record(AuditEntry("auth.profile.updated", actorUserId = userId, objectType = "user", objectId = userId.toString(),
                metadata = mapOf("fields" to changed), ipAddress = client.ip))
        }
        return profile(userId)
    }

    private fun validNames(firstName: String, lastName: String): Pair<String, String> {
        val first = firstName.trim()
        val last = lastName.trim()
        if (first.isEmpty() || last.isEmpty()) throw ValidationException("First and last name are required")
        if ((first + last).any { Character.isISOControl(it) }) throw ValidationException("Names must not contain control characters")
        return first to last
    }

    private fun validPhone(phone: String?): String? = phone?.trim()?.takeIf { it.isNotEmpty() }?.also {
        if (!Regex("^\\+?[0-9]{8,15}$").matches(it)) throw ValidationException("Invalid phone number", code = "INVALID_PHONE")
    }

    @Transactional(readOnly = true)
    fun profile(userId: UUID): UserProfile {
        val u = users.findById(userId) ?: throw NotFoundException()
        return UserProfile(u.id, u.email, u.firstName, u.lastName, u.phone, u.emailVerifiedAt != null, mfa.isActive(u.id), u.createdAt,
            UserFeatures(personalSpace = personalFeature.enabled))
    }
}
