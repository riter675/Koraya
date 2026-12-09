package com.fincore.shared

import com.fincore.shared.domain.TooManyRequestsException
import com.fincore.shared.security.RateLimitProperties
import com.fincore.shared.security.RateLimitStore
import com.fincore.shared.security.RateLimiter
import com.fincore.support.IntegrationTest
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.transaction.support.TransactionTemplate
import java.time.Clock
import java.util.UUID
import java.util.concurrent.Callable
import java.util.concurrent.Executors

class RateLimitIT : IntegrationTest() {
    @Autowired lateinit var store: RateLimitStore
    @Autowired lateinit var tx: TransactionTemplate

    private fun instance(limit: Int) = RateLimiter(RateLimitProperties(limits = mapOf("auth" to limit)), Clock.systemUTC(), store)

    @Test
    fun `instances share one budget through PostgreSQL, also under concurrency`() {
        assertThat(store.javaClass.simpleName).isEqualTo("PostgresRateLimitStore")
        val a = instance(10)
        val b = instance(10)
        val ip = "203.0.113.${(1..250).random()}-${UUID.randomUUID()}"
        val pool = Executors.newFixedThreadPool(8)
        val outcomes = (1..16).map { i -> pool.submit(Callable { runCatching { (if (i % 2 == 0) a else b).check("auth", ip) }.isSuccess }) }.map { it.get() }
        pool.shutdown()
        assertThat(outcomes.count { it }).`as`("exactly the limit passes across both instances").isEqualTo(10)
        assertThrows<TooManyRequestsException> { a.check("auth", ip) }
        a.check("auth", "$ip-other") // other subjects unaffected
    }

    @Test
    fun `a hit counted during a transaction that rolls back is kept`() {
        val limiter = instance(2)
        val ip = "198.51.100.7-${UUID.randomUUID()}"
        runCatching { tx.executeWithoutResult { limiter.check("auth", ip); limiter.check("auth", ip); error("request fails") } }
        assertThrows<TooManyRequestsException> { limiter.check("auth", ip) }
    }

    @Test
    fun `session calls have a per-user budget`() {
        // The test profile sets `api` to 100000; check the semantics with the same store and a tiny budget.
        val limiter = RateLimiter(RateLimitProperties(limits = mapOf("api" to 2)), Clock.systemUTC(), store)
        val subject = UUID.randomUUID().toString()
        limiter.check("api", subject)
        limiter.check("api", subject)
        assertThat(assertThrows<TooManyRequestsException> { limiter.check("api", subject) }.retryAfterSeconds).isBetween(1, 60)

        // And the security filter counts every authenticated call against the caller's `api` bucket.
        val s = api.signUp()
        fun hits() = jdbc.sql("SELECT coalesce(sum(hits), 0) FROM rate_limit_window WHERE bucket_key = :k").param("k", "api|${s.userId}")
            .query(Long::class.java).single()!!
        val before = hits()
        api.get("/api/v1/me", s.accessToken)
        api.get("/api/v1/organizations", s.accessToken)
        assertThat(hits() - before).isEqualTo(2)
    }
}
