package com.fincore.identity.domain

import com.fincore.shared.domain.ValidationException

/**
 * NIST SP 800-63B aligned: length over composition rules, blocklist of common passwords,
 * no password equal to / containing the email local part. Max length bounds hashing cost.
 */
object PasswordPolicy {
    const val MIN_LENGTH = 12
    const val MAX_LENGTH = 128

    private val common = setOf(
        "password1234", "123456789012", "motdepasse123", "azertyuiop12", "qwertyuiop12", "passwordpassword",
        "admin1234567", "welcome12345", "iloveyou1234", "000000000000", "111111111111", "abcdefghijkl",
        "password123!", "Password1234", "changeme1234", "letmein12345",
    ).map { it.lowercase() }.toSet()

    fun validate(password: String, email: String) {
        if (password.length < MIN_LENGTH) throw ValidationException("Password must contain at least $MIN_LENGTH characters", code = "WEAK_PASSWORD")
        if (password.length > MAX_LENGTH) throw ValidationException("Password must contain at most $MAX_LENGTH characters", code = "WEAK_PASSWORD")
        if (password.isBlank() || password.toSet().size < 4) throw ValidationException("Password is too simple", code = "WEAK_PASSWORD")
        if (password.lowercase() in common) throw ValidationException("Password is too common", code = "WEAK_PASSWORD")
        val local = email.substringBefore('@').lowercase()
        if (local.length >= 4 && password.lowercase().contains(local)) {
            throw ValidationException("Password must not contain your email address", code = "WEAK_PASSWORD")
        }
    }
}

object EmailAddress {
    private val pattern = Regex("^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,185}\\.[A-Za-z]{2,24}$")

    fun normalize(email: String): String = email.trim().lowercase()

    fun requireValid(email: String): String {
        val trimmed = email.trim()
        if (trimmed.length > 254 || !pattern.matches(trimmed)) throw ValidationException("Invalid email address", code = "INVALID_EMAIL")
        return trimmed
    }
}
