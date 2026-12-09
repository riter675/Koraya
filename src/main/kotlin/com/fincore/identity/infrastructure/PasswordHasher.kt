package com.fincore.identity.infrastructure

import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.security.crypto.argon2.Argon2PasswordEncoder
import org.springframework.stereotype.Component

@ConfigurationProperties(prefix = "fincore.identity.argon2")
data class Argon2Properties(
    // OWASP Password Storage Cheat Sheet baseline for Argon2id: m=19 MiB, t=2, p=1.
    val memoryKib: Int = 19_456,
    val iterations: Int = 2,
    val parallelism: Int = 1,
)

/** Argon2id hashing (Bouncy Castle implementation via Spring Security). */
@Component
class PasswordHasher(props: Argon2Properties) {
    private val encoder = Argon2PasswordEncoder(16, 32, props.parallelism, props.memoryKib, props.iterations)

    /** Hash of a random value, verified when the account does not exist to equalize timing. */
    private val dummyHash: String = encoder.encode("dummy-password-for-timing-equalization")!!

    fun hash(raw: String): String = encoder.encode(raw)!!

    fun matches(raw: String, hash: String): Boolean = encoder.matches(raw, hash)

    fun burnTime(raw: String) {
        encoder.matches(raw, dummyHash)
    }

    fun needsRehash(hash: String): Boolean = encoder.upgradeEncoding(hash)
}
