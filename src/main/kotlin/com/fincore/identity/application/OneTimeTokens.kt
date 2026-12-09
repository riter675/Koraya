package com.fincore.identity.application

import com.fincore.shared.infrastructure.Hashing
import com.fincore.shared.infrastructure.TokenGenerator
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Component
import org.springframework.transaction.annotation.Propagation
import org.springframework.transaction.annotation.Transactional
import java.sql.Timestamp
import java.time.Clock
import java.time.Duration
import java.util.UUID

enum class TokenPurpose { EMAIL_VERIFICATION, PASSWORD_RESET }

/** Single-use, expiring tokens. Issuing a new token invalidates the previous ones of the same purpose. */
@Component
class OneTimeTokens(private val jdbc: JdbcClient, private val tokens: TokenGenerator, private val clock: Clock) {
    @Transactional(propagation = Propagation.MANDATORY)
    fun issue(userId: UUID, purpose: TokenPurpose, ttl: Duration): String {
        jdbc.sql("UPDATE one_time_token SET consumed_at = now() WHERE user_id = :u AND purpose = :p AND consumed_at IS NULL")
            .param("u", userId).param("p", purpose.name).update()
        val raw = tokens.token("fct_")
        jdbc.sql("INSERT INTO one_time_token (token_hash, user_id, purpose, expires_at) VALUES (:h, :u, :p, :e)")
            .param("h", Hashing.sha256(raw)).param("u", userId).param("p", purpose.name)
            .param("e", Timestamp.from(clock.instant().plus(ttl))).update()
        return raw
    }

    /** Atomically consumes the token; returns the owner or null if unknown, expired or already used. */
    @Transactional(propagation = Propagation.MANDATORY)
    fun consume(raw: String, purpose: TokenPurpose): UUID? = jdbc.sql(
        """
        UPDATE one_time_token SET consumed_at = now()
        WHERE token_hash = :h AND purpose = :p AND consumed_at IS NULL AND expires_at > now()
        RETURNING user_id
        """.trimIndent(),
    ).param("h", Hashing.sha256(raw)).param("p", purpose.name).query(UUID::class.java).optional().orElse(null)
}
