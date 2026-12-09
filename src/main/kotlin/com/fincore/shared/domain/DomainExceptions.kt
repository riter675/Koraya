package com.fincore.shared.domain

/**
 * Business-level failures. Each maps to exactly one HTTP status and a stable
 * machine-readable [code] (documented in docs/api/error-catalog.md).
 * Messages must never contain secrets, tokens or internal details.
 */
sealed class DomainException(
    val code: String,
    override val message: String,
) : RuntimeException(message)

class ValidationException(
    message: String,
    code: String = "VALIDATION_ERROR",
    val fieldErrors: Map<String, String> = emptyMap(),
) : DomainException(code, message)

class NotFoundException(message: String = "Resource not found", code: String = "NOT_FOUND") :
    DomainException(code, message)

class ConflictException(message: String, code: String = "CONFLICT") : DomainException(code, message)

class ForbiddenException(message: String = "You are not allowed to perform this operation", code: String = "FORBIDDEN") :
    DomainException(code, message)

class UnauthorizedException(message: String = "Authentication required", code: String = "UNAUTHORIZED") :
    DomainException(code, message)

class TooManyRequestsException(message: String = "Too many requests", val retryAfterSeconds: Long = 60) :
    DomainException("RATE_LIMITED", message)

/** A request that is well-formed but violates a business rule (HTTP 422). */
class BusinessRuleException(message: String, code: String) : DomainException(code, message)

/** A dependency needed to complete the request safely is unavailable (HTTP 503); the client may retry later. */
class ServiceUnavailableException(message: String, code: String, val retryAfterSeconds: Long? = null) : DomainException(code, message)
