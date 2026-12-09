package com.fincore.identity.domain

import java.nio.ByteBuffer
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/** RFC 6238 TOTP (HMAC-SHA1, 30 s step, 6 digits) - the profile supported by all authenticator apps. */
object Totp {
    const val STEP_SECONDS = 30L
    const val DIGITS = 6

    fun step(epochSeconds: Long): Long = epochSeconds / STEP_SECONDS

    fun code(secret: ByteArray, step: Long): String {
        val mac = Mac.getInstance("HmacSHA1")
        mac.init(SecretKeySpec(secret, "HmacSHA1"))
        val hash = mac.doFinal(ByteBuffer.allocate(8).putLong(step).array())
        val offset = hash[hash.size - 1].toInt() and 0x0f
        val binary = ((hash[offset].toInt() and 0x7f) shl 24) or
            ((hash[offset + 1].toInt() and 0xff) shl 16) or
            ((hash[offset + 2].toInt() and 0xff) shl 8) or
            (hash[offset + 3].toInt() and 0xff)
        return (binary % 1_000_000).toString().padStart(DIGITS, '0')
    }

    /**
     * Returns the matched step if [candidate] is valid within +/- [window] steps AND strictly
     * greater than [lastUsedStep] (replay protection), otherwise null. Constant-time comparison.
     */
    fun verify(secret: ByteArray, candidate: String, epochSeconds: Long, lastUsedStep: Long, window: Int = 1): Long? {
        if (candidate.length != DIGITS || !candidate.all { it.isDigit() }) return null
        val current = step(epochSeconds)
        var matched: Long? = null
        for (s in (current - window)..(current + window)) {
            val expected = code(secret, s)
            if (java.security.MessageDigest.isEqual(expected.toByteArray(), candidate.toByteArray()) && s > lastUsedStep) {
                matched = s
            }
        }
        return matched
    }
}

object Base32 {
    private const val ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"

    fun encode(data: ByteArray): String {
        val sb = StringBuilder()
        var buffer = 0
        var bits = 0
        for (b in data) {
            buffer = (buffer shl 8) or (b.toInt() and 0xff)
            bits += 8
            while (bits >= 5) {
                sb.append(ALPHABET[(buffer shr (bits - 5)) and 31])
                bits -= 5
            }
        }
        if (bits > 0) sb.append(ALPHABET[(buffer shl (5 - bits)) and 31])
        return sb.toString()
    }

    fun decode(text: String): ByteArray {
        val clean = text.uppercase().replace("=", "").replace(" ", "")
        val out = java.io.ByteArrayOutputStream()
        var buffer = 0
        var bits = 0
        for (c in clean) {
            val v = ALPHABET.indexOf(c)
            require(v >= 0) { "Invalid base32" }
            buffer = (buffer shl 5) or v
            bits += 5
            if (bits >= 8) {
                out.write((buffer shr (bits - 8)) and 0xff)
                bits -= 8
            }
        }
        return out.toByteArray()
    }
}
