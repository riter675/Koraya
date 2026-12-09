package com.fincore.shared.security

import com.fincore.shared.domain.ForbiddenException
import com.fincore.shared.domain.UnauthorizedException
import org.springframework.security.core.context.SecurityContextHolder
import java.util.UUID

/** Who is calling: a person with a session, or a machine client with an API key. */
sealed interface Principal {
    /** Stable id used to namespace per-caller state such as idempotency keys. */
    val subjectId: UUID
}

/** Principal resolved from a valid, non-revoked session access token. */
data class AuthenticatedUser(
    val userId: UUID,
    val sessionId: UUID,
    val email: String,
) : Principal {
    override val subjectId: UUID get() = userId
}

/**
 * Principal resolved from an API key. The key acts on behalf of [ownerUserId] inside [organizationId]
 * only, limited to [scopes] (permission names) intersected with the owner's current role.
 */
data class ApiKeyPrincipal(
    val keyId: UUID,
    val organizationId: UUID,
    val ownerUserId: UUID,
    val scopes: Set<String>,
    val rateLimitPerMinute: Int,
) : Principal {
    override val subjectId: UUID get() = keyId
}

object CurrentPrincipal {
    fun get(): Principal = orNull() ?: throw UnauthorizedException()

    fun orNull(): Principal? = SecurityContextHolder.getContext().authentication?.principal as? Principal

    fun apiKeyId(): UUID? = (orNull() as? ApiKeyPrincipal)?.keyId
}

/** Endpoints about the person themself (profile, sessions, MFA, organizations they belong to) need a session, not a key. */
object CurrentUser {
    fun get(): AuthenticatedUser = when (val p = CurrentPrincipal.get()) {
        is AuthenticatedUser -> p
        is ApiKeyPrincipal -> throw ForbiddenException("This endpoint requires a user session, not an API key", "USER_SESSION_REQUIRED")
    }

    fun orNull(): AuthenticatedUser? = CurrentPrincipal.orNull() as? AuthenticatedUser
}

/** Implemented by the identity module; keeps the security filter free of identity internals. */
interface BearerTokenAuthenticator {
    fun authenticate(rawToken: String): AuthenticatedUser?
}

/** Implemented by the developer module. Tokens with [API_KEY_PREFIX] are API keys. */
interface ApiKeyAuthenticator {
    fun authenticate(rawToken: String): ApiKeyPrincipal?

    companion object {
        const val API_KEY_PREFIX = "fck_"
    }
}
