package com.fincore.shared.idempotency

import com.fincore.shared.domain.ConflictException
import com.fincore.shared.domain.ValidationException
import com.fincore.shared.infrastructure.Hashing
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Service
import org.springframework.transaction.support.TransactionTemplate
import java.util.UUID

data class StoredResponse(val status: Int, val body: String, val replayed: Boolean = false)

/**
 * Database-backed idempotency (spec 5.4).
 *  - same key + same fingerprint  -> original response is replayed, no new operation;
 *  - same key + other fingerprint -> 422 IDEMPOTENCY_KEY_REUSED;
 *  - same key while in progress   -> 409 IDEMPOTENCY_REQUEST_IN_PROGRESS.
 * The reservation row is inserted with ON CONFLICT DO NOTHING in its own transaction (so exactly
 * one concurrent caller wins), and is completed in the SAME transaction as the business
 * operation: either both commit or neither does. A failed operation releases the key.
 * Stale IN_PROGRESS reservations (crashed process) can be taken over after [STALE_SECONDS].
 */
@Service
class IdempotencyService(
    private val jdbc: JdbcClient,
    @Qualifier("requiresNewTransactionTemplate") private val requiresNew: TransactionTemplate,
    private val transactionTemplate: TransactionTemplate,
) {
    fun execute(scope: String, principalId: UUID, key: String, requestFingerprint: String, operation: () -> StoredResponse): StoredResponse {
        if (!KEY_PATTERN.matches(key)) {
            throw ValidationException("Idempotency-Key must be 8-128 characters [A-Za-z0-9_-]", code = "INVALID_IDEMPOTENCY_KEY")
        }
        val fingerprint = Hashing.sha256Hex(requestFingerprint)
        val reserved = requiresNew.execute { reserve(scope, principalId, key, fingerprint) } ?: false
        if (!reserved) {
            val existing = find(scope, principalId, key) ?: throw ConflictException(
                "Idempotency key state changed concurrently, retry", "IDEMPOTENCY_REQUEST_IN_PROGRESS",
            )
            if (existing.fingerprint != fingerprint) {
                throw ValidationException("Idempotency-Key was already used with a different request", code = "IDEMPOTENCY_KEY_REUSED")
            }
            if (existing.status == "COMPLETED") return StoredResponse(existing.responseStatus!!, existing.responseBody!!, replayed = true)
            throw ConflictException("A request with this Idempotency-Key is still being processed", "IDEMPOTENCY_REQUEST_IN_PROGRESS")
        }
        try {
            return transactionTemplate.execute {
                val response = operation()
                jdbc.sql(
                    """
                    UPDATE idempotency_record SET status='COMPLETED', response_status=:st, response_body=:body, updated_at=now()
                    WHERE scope=:scope AND principal_id=:p AND idempotency_key=:k
                    """.trimIndent(),
                ).param("st", response.status).param("body", response.body)
                    .param("scope", scope).param("p", principalId).param("k", key).update()
                response
            }!!
        } catch (e: Exception) {
            requiresNew.executeWithoutResult {
                jdbc.sql("DELETE FROM idempotency_record WHERE scope=:scope AND principal_id=:p AND idempotency_key=:k AND status='IN_PROGRESS'")
                    .param("scope", scope).param("p", principalId).param("k", key).update()
            }
            throw e
        }
    }

    private fun reserve(scope: String, principalId: UUID, key: String, fingerprint: String): Boolean {
        val inserted = jdbc.sql(
            """
            INSERT INTO idempotency_record (scope, principal_id, idempotency_key, request_fingerprint, status, expires_at)
            VALUES (:scope, :p, :k, :f, 'IN_PROGRESS', now() + interval '24 hours')
            ON CONFLICT (scope, principal_id, idempotency_key) DO NOTHING
            """.trimIndent(),
        ).param("scope", scope).param("p", principalId).param("k", key).param("f", fingerprint).update()
        if (inserted == 1) return true
        // Take over an expired record, or a stale in-progress one left by a crashed process.
        val takenOver = jdbc.sql(
            """
            UPDATE idempotency_record SET request_fingerprint=:f, status='IN_PROGRESS', response_status=NULL, response_body=NULL,
                   created_at=now(), updated_at=now(), expires_at=now() + interval '24 hours'
            WHERE scope=:scope AND principal_id=:p AND idempotency_key=:k
              AND (expires_at < now() OR (status='IN_PROGRESS' AND updated_at < now() - make_interval(secs => :stale)))
            """.trimIndent(),
        ).param("f", fingerprint).param("scope", scope).param("p", principalId).param("k", key)
            .param("stale", STALE_SECONDS.toDouble()).update()
        return takenOver == 1
    }

    private data class Rec(val fingerprint: String, val status: String, val responseStatus: Int?, val responseBody: String?)

    private fun find(scope: String, principalId: UUID, key: String): Rec? = jdbc.sql(
        "SELECT request_fingerprint, status, response_status, response_body FROM idempotency_record WHERE scope=:scope AND principal_id=:p AND idempotency_key=:k",
    ).param("scope", scope).param("p", principalId).param("k", key)
        .query { rs, _ -> Rec(rs.getString(1), rs.getString(2), rs.getObject(3) as Int?, rs.getString(4)) }
        .optional().orElse(null)

    companion object {
        const val STALE_SECONDS = 300L
        private val KEY_PATTERN = Regex("^[A-Za-z0-9_-]{8,128}$")
    }
}
