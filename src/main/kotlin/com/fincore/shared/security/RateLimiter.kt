package com.fincore.shared.security

import com.fincore.shared.domain.TooManyRequestsException
import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.stereotype.Component
import java.time.Clock
import java.util.concurrent.ConcurrentHashMap

@ConfigurationProperties(prefix = "fincore.rate-limit")
data class RateLimitProperties(
    val enabled: Boolean = true,
    /** bucket name -> max requests per window */
    val limits: Map<String, Int> = mapOf("auth" to 20, "register" to 5, "password-reset" to 5, "api" to 600),
    val windowSeconds: Long = 60,
)

/**
 * Fixed-window in-memory limiter keyed by (bucket, subject).
 * Limitation (documented in ADR-0005): per-instance state. A multi-instance deployment must
 * move this to Redis or the API gateway. Account-level brute-force protection does not rely
 * on this limiter: it is enforced in the database (failed attempts + lockout).
 */
@Component
class RateLimiter(private val props: RateLimitProperties, private val clock: Clock) {
    private data class Window(val start: Long, var count: Int)

    private val windows = ConcurrentHashMap<String, Window>()

    fun check(bucket: String, subject: String) {
        val limit = props.limits[bucket] ?: return
        check(bucket, subject, limit)
    }

    /** Same window, with a limit chosen by the caller (e.g. stored per API key). */
    fun check(bucket: String, subject: String, limit: Int) {
        if (!props.enabled) return
        val now = clock.millis()
        val windowMs = props.windowSeconds * 1000
        val key = "$bucket|$subject"
        var exceeded = false
        var retryAfter = props.windowSeconds
        windows.compute(key) { _, w ->
            val current = if (w == null || now - w.start >= windowMs) Window(now, 0) else w
            current.count++
            if (current.count > limit) {
                exceeded = true
                retryAfter = maxOf(1, (windowMs - (now - current.start)) / 1000)
            }
            current
        }
        if (windows.size > 100_000) evictExpired(now, windowMs)
        if (exceeded) throw TooManyRequestsException("Too many requests. Retry later.", retryAfter)
    }

    private fun evictExpired(now: Long, windowMs: Long) {
        windows.entries.removeIf { now - it.value.start >= windowMs }
    }

    fun reset() = windows.clear()
}
