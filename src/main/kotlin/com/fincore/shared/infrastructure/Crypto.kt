package com.fincore.shared.infrastructure

import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.stereotype.Component
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64
import java.util.HexFormat
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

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

@ConfigurationProperties(prefix = "fincore.crypto")
data class CryptoProperties(
    /** keyId -> base64 encoded 256-bit AES key. Supplied via environment, never committed. */
    val keys: Map<String, String> = emptyMap(),
    val activeKeyId: String = "",
)

/**
 * AES-256-GCM field encryption for secrets that must be recoverable (TOTP seeds).
 * Format: [keyIdLength:1][keyId][iv:12][ciphertext+tag]. The key id allows rotation.
 */
@Component
class FieldEncryptor(props: CryptoProperties) {
    private val keys: Map<String, SecretKeySpec>
    private val activeKeyId: String = props.activeKeyId
    private val random = SecureRandom()

    init {
        // Blank entries are unconfigured placeholders (e.g. an unset environment variable).
        val configured = props.keys.filterValues { it.isNotBlank() }
        require(activeKeyId in configured) {
            "fincore.crypto.keys must define a non-empty value for the active key '${props.activeKeyId}'"
        }
        keys = configured.mapValues { (id, b64) ->
            val raw = Base64.getDecoder().decode(b64)
            require(raw.size == 32) { "Encryption key '$id' must be 32 bytes (base64 of 256 bits)" }
            SecretKeySpec(raw, "AES")
        }
    }

    fun encrypt(plain: ByteArray): ByteArray {
        val iv = ByteArray(12).also { random.nextBytes(it) }
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, keys.getValue(activeKeyId), GCMParameterSpec(128, iv))
        val idBytes = activeKeyId.toByteArray(Charsets.UTF_8)
        return byteArrayOf(idBytes.size.toByte()) + idBytes + iv + cipher.doFinal(plain)
    }

    fun decrypt(blob: ByteArray): ByteArray {
        val idLen = blob[0].toInt()
        val keyId = String(blob, 1, idLen, Charsets.UTF_8)
        val key = keys[keyId] ?: throw IllegalStateException("Unknown encryption key id")
        val iv = blob.copyOfRange(1 + idLen, 1 + idLen + 12)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, iv))
        return cipher.doFinal(blob, 1 + idLen + 12, blob.size - 1 - idLen - 12)
    }
}
