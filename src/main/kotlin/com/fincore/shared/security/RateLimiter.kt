package com.fincore.shared.security

import com.fincore.shared.domain.TooManyRequestsException
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Component
import org.springframework.transaction.support.TransactionTemplate
import java.time.Clock
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicLong

@ConfigurationProperties(prefix = "fincore.rate-limit")
data class RateLimitProperties(
    val enabled: Boolean = true,
    /** bucket name -> max requests per window */
    val limits: Map<String, Int> = mapOf("auth" to 20, "register" to 5, "password-reset" to 5, "api" to 600, "support" to 3),
    val windowSeconds: Long = 60,
    /** `postgres` (shared by all instances, default) or `memory` (single instance only). */
    val store: String = "postgres",
)

/** Counts hits of [key] in the fixed window starting at [windowStart] (epoch millis) and returns the new count. */
interface RateLimitStore {
    fun hit(key: String, windowStart: Long, windowMillis: Long): Int
    fun clear()
}

/** Per-process counters: correct only with a single instance (ADR-0005). */
class MemoryRateLimitStore : RateLimitStore {
    private val windows = ConcurrentHashMap<String, Int>()

    override fun hit(key: String, windowStart: Long, windowMillis: Long): Int {
        if (windows.size > 100_000) windows.keys.removeIf { it.substringAfterLast('|').toLong() < windowStart }
        return windows.merge("$key|$windowStart", 1, Int::plus)!!
    }

    override fun clear() = windows.clear()
}

/**
 * Counters shared by every instance through PostgreSQL (ADR-0015): one upsert per check on an UNLOGGED
 * table, in its own short transaction so a rolled-back request never erases a hit.
 */
@Component
@ConditionalOnProperty(prefix = "fincore.rate-limit", name = ["store"], havingValue = "postgres", matchIfMissing = true)
class PostgresRateLimitStore(
    private val jdbc: JdbcClient,
    @Qualifier("requiresNewTransactionTemplate") private val tx: TransactionTemplate,
) : RateLimitStore {
    private val calls = AtomicLong()

    override fun hit(key: String, windowStart: Long, windowMillis: Long): Int = tx.execute {
        if (calls.incrementAndGet() % 1000 == 0L) jdbc.sql("DELETE FROM rate_limit_window WHERE expires_at < now()").update()
        jdbc.sql(
            """
            INSERT INTO rate_limit_window (bucket_key, window_start, hits, expires_at)
            VALUES (:k, :w, 1, to_timestamp((:w + :len) / 1000.0))
            ON CONFLICT (bucket_key, window_start) DO UPDATE SET hits = rate_limit_window.hits + 1
            RETURNING hits
            """.trimIndent(),
        ).param("k", key.take(200)).param("w", windowStart).param("len", windowMillis).query(Int::class.java).single()
    }!!

    override fun clear() {
        tx.executeWithoutResult { jdbc.sql("DELETE FROM rate_limit_window").update() }
    }
}

@Component
@ConditionalOnProperty(prefix = "fincore.rate-limit", name = ["store"], havingValue = "memory")
class MemoryRateLimitStoreBean : RateLimitStore by MemoryRateLimitStore()

/**
 * Fixed-window limiter keyed by (bucket, subject), windows aligned on multiples of the window length.
 * The store decides the scope: shared through PostgreSQL by default, in memory for a single instance.
 * Account-level brute-force protection does not rely on this limiter: it is enforced in the database
 * (failed attempts + lockout).
 */
@Component
class RateLimiter(private val props: RateLimitProperties, private val clock: Clock, private val store: RateLimitStore = MemoryRateLimitStore()) {

    fun check(bucket: String, subject: String) {
        val limit = props.limits[bucket] ?: return
        check(bucket, subject, limit)
    }

    /** Same window, with a limit chosen by the caller (e.g. stored per API key). */
    fun check(bucket: String, subject: String, limit: Int) {
        if (!props.enabled) return
        val now = clock.millis()
        val windowMs = props.windowSeconds * 1000
        val start = now - Math.floorMod(now, windowMs)
        val count = store.hit("$bucket|$subject", start, windowMs)
        if (count > limit) {
            throw TooManyRequestsException("Too many requests. Retry later.", maxOf(1, (start + windowMs - now + 999) / 1000))
        }
    }

    fun reset() = store.clear()
}
