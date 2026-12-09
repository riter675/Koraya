package com.fincore.identity.infrastructure

import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.sql.ResultSet
import java.time.Instant
import java.util.UUID

data class UserRecord(
    val id: UUID,
    val email: String,
    val emailNormalized: String,
    val passwordHash: String,
    val firstName: String,
    val lastName: String,
    val phone: String?,
    val status: String,
    val emailVerifiedAt: Instant?,
    val failedLoginCount: Int,
    val lockedUntil: Instant?,
    val createdAt: Instant,
)

@Repository
class UserRepository(private val jdbc: JdbcClient) {
    private val columns = "id, email, email_normalized, password_hash, first_name, last_name, phone, status, email_verified_at, failed_login_count, locked_until, created_at"

    fun findByEmail(normalized: String): UserRecord? =
        jdbc.sql("SELECT $columns FROM app_user WHERE email_normalized = :e").param("e", normalized).query(::map).optional().orElse(null)

    fun findById(id: UUID): UserRecord? =
        jdbc.sql("SELECT $columns FROM app_user WHERE id = :id").param("id", id).query(::map).optional().orElse(null)

    /** Returns false when the email is already registered (race-safe via the unique constraint). */
    fun insertIfAbsent(id: UUID, email: String, normalized: String, hash: String, first: String, last: String, phone: String?): Boolean =
        jdbc.sql(
            """
            INSERT INTO app_user (id, email, email_normalized, password_hash, first_name, last_name, phone)
            VALUES (:id, :email, :norm, :hash, :first, :last, :phone)
            ON CONFLICT (email_normalized) DO NOTHING
            """.trimIndent(),
        ).param("id", id).param("email", email).param("norm", normalized).param("hash", hash)
            .param("first", first).param("last", last).param("phone", phone).update() == 1

    /** Atomically increments the failure counter and returns the new value. */
    fun incrementFailedLogins(id: UUID): Int =
        jdbc.sql("UPDATE app_user SET failed_login_count = failed_login_count + 1, updated_at = now() WHERE id = :id RETURNING failed_login_count")
            .param("id", id).query(Int::class.java).single()

    fun lockUntil(id: UUID, until: Instant) {
        jdbc.sql("UPDATE app_user SET locked_until = :until WHERE id = :id").param("until", java.sql.Timestamp.from(until)).param("id", id).update()
    }

    fun resetFailedLogins(id: UUID) {
        jdbc.sql("UPDATE app_user SET failed_login_count = 0, locked_until = NULL WHERE id = :id AND (failed_login_count <> 0 OR locked_until IS NOT NULL)")
            .param("id", id).update()
    }

    fun updatePassword(id: UUID, hash: String) {
        jdbc.sql(
            "UPDATE app_user SET password_hash = :h, password_changed_at = now(), failed_login_count = 0, locked_until = NULL, updated_at = now() WHERE id = :id",
        ).param("h", hash).param("id", id).update()
    }

    fun updateProfile(id: UUID, first: String, last: String, phone: String?) {
        jdbc.sql("UPDATE app_user SET first_name = :first, last_name = :last, phone = :phone, updated_at = now() WHERE id = :id")
            .param("first", first).param("last", last).param("phone", phone).param("id", id).update()
    }

    fun markEmailVerified(id: UUID): Boolean =
        jdbc.sql(
            "UPDATE app_user SET status = 'ACTIVE', email_verified_at = now(), updated_at = now() WHERE id = :id AND status = 'PENDING_VERIFICATION'",
        ).param("id", id).update() == 1

    private fun map(rs: ResultSet, @Suppress("UNUSED_PARAMETER") n: Int) = UserRecord(
        id = rs.getObject("id", UUID::class.java),
        email = rs.getString("email"),
        emailNormalized = rs.getString("email_normalized"),
        passwordHash = rs.getString("password_hash"),
        firstName = rs.getString("first_name"),
        lastName = rs.getString("last_name"),
        phone = rs.getString("phone"),
        status = rs.getString("status"),
        emailVerifiedAt = rs.getTimestamp("email_verified_at")?.toInstant(),
        failedLoginCount = rs.getInt("failed_login_count"),
        lockedUntil = rs.getTimestamp("locked_until")?.toInstant(),
        createdAt = rs.getTimestamp("created_at").toInstant(),
    )
}
