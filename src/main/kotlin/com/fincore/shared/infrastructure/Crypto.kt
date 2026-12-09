package com.fincore.shared.infrastructure

import org.springframework.stereotype.Component
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64
import java.util.HexFormat

object Hashing {
    fun sha256(bytes: ByteArray): ByteArray = MessageDigest.getInstance("SHA-256").digest(bytes)
    fun sha256(text: String): ByteArray = sha256(text.toByteArray(Charsets.UTF_8))
    fun sha256Hex(text: String): String = HexFormat.of().formatHex(sha256(text))
    fun sha256Hex(bytes: ByteArray): String = HexFormat.of().formatHex(sha256(bytes))

    fun constantTimeEquals(a: ByteArray, b: ByteArray): Boolean = MessageDigest.isEqual(a, b)
}

/**
 * Opaque high-entropy secrets (session tokens, verification tokens, recovery codes).
 * They are returned once to the client and only their SHA-256 digest is persisted:
 * a 256-bit random value does not need a slow password hash.
 */
@Component
class TokenGenerator {
    private val random = SecureRandom()

    fun token(prefix: String, bytes: Int = 32): String {
        val buf = ByteArray(bytes)
        random.nextBytes(buf)
        return prefix + Base64.getUrlEncoder().withoutPadding().encodeToString(buf)
    }

    fun randomBytes(n: Int): ByteArray = ByteArray(n).also { random.nextBytes(it) }

    /** Human-friendly recovery code: 10 chars from an unambiguous alphabet, grouped 5-5. */
    fun recoveryCode(): String {
        val alphabet = "ABCDEFGHJKMNPQRSTVWXYZ23456789"
        val chars = (1..10).map { alphabet[random.nextInt(alphabet.length)] }.joinToString("")
        return chars.substring(0, 5) + "-" + chars.substring(5)
    }
}

