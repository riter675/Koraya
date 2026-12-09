package com.fincore.shared.security

import com.fincore.shared.domain.UnauthorizedException
import org.springframework.security.core.context.SecurityContextHolder
import java.util.UUID

/** Principal resolved from a valid, non-revoked session access token. */
data class AuthenticatedUser(
    val userId: UUID,
    val sessionId: UUID,
    val email: String,
)

object CurrentUser {
    fun get(): AuthenticatedUser =
        SecurityContextHolder.getContext().authentication?.principal as? AuthenticatedUser
            ?: throw UnauthorizedException()

    fun orNull(): AuthenticatedUser? =
        SecurityContextHolder.getContext().authentication?.principal as? AuthenticatedUser
}

/** Implemented by the identity module; keeps the security filter free of identity internals. */
interface BearerTokenAuthenticator {
    fun authenticate(rawToken: String): AuthenticatedUser?
}
