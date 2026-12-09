package com.fincore.identity.infrastructure

import com.fincore.shared.domain.ServiceUnavailableException
import io.micrometer.core.instrument.Counter
import io.micrometer.core.instrument.Gauge
import io.micrometer.core.instrument.MeterRegistry
import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.security.crypto.argon2.Argon2PasswordEncoder
import org.springframework.stereotype.Component
import java.time.Duration
import java.util.concurrent.Semaphore
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

@ConfigurationProperties(prefix = "fincore.identity.argon2")
data class Argon2Properties(
    // OWASP Password Storage Cheat Sheet baseline for Argon2id: m=19 MiB, t=2, p=1.
    val memoryKib: Int = 19_456,
    val iterations: Int = 2,
    val parallelism: Int = 1,
    /** Hash computations allowed at once; 0 = half the CPUs, so a burst of sign-ins leaves CPU for every other request. */
    val maxConcurrent: Int = 0,
    /** Requests allowed to wait for a slot; 0 = 4 × maxConcurrent. Beyond it the request is refused at once, so waiting
     *  sign-ins never hold every web thread. */
    val maxWaiting: Int = 0,
    /** Longest wait for a slot before the request is refused with 503 AUTH_BUSY. */
    val maxWait: Duration = Duration.ofSeconds(5),
)

/**
 * Argon2id hashing (Bouncy Castle implementation via Spring Security), behind a bounded gate.
 *
 * Measured without the gate (LOAD_TESTING.md § 4.1): 620 simultaneous sign-ins used ~10 of 12 CPUs for a minute and
 * delayed every other request. The cost is deliberately NOT lowered; instead at most [Argon2Properties.maxConcurrent]
 * hashes run at once, a bounded number wait, and the rest get 503 with Retry-After. Every path that hashes or
 * verifies (including [burnTime] for unknown accounts) goes through the same gate, so timing stays equal.
 */
@Component
class PasswordHasher(props: Argon2Properties, meters: MeterRegistry) {
    private val encoder = Argon2PasswordEncoder(16, 32, props.parallelism, props.memoryKib, props.iterations)

    val maxConcurrent: Int =
        if (props.maxConcurrent > 0) props.maxConcurrent else (Runtime.getRuntime().availableProcessors() / 2).coerceAtLeast(1)
    private val maxWaiting: Int = if (props.maxWaiting > 0) props.maxWaiting else maxConcurrent * 4
    private val gate = BoundedGate(maxConcurrent, maxWaiting, props.maxWait)
    private val rejected: Counter = Counter.builder("fincore.auth.hashing.rejected")
        .description("Password hash computations refused because the gate was full (503 AUTH_BUSY)").register(meters)

    init {
        Gauge.builder("fincore.auth.hashing.waiting", gate) { it.waiting.toDouble() }
            .description("Requests waiting for a password hashing slot").register(meters)
        Gauge.builder("fincore.auth.hashing.active", gate) { it.active.toDouble() }
            .description("Password hash computations running").register(meters)
    }

    /** Hash of a random value, verified when the account does not exist to equalize timing. */
    private val dummyHash: String = encoder.encode("dummy-password-for-timing-equalization")!!

    fun hash(raw: String): String = gated { encoder.encode(raw)!! }

    fun matches(raw: String, hash: String): Boolean = gated { encoder.matches(raw, hash) }

    fun burnTime(raw: String) {
        gated { encoder.matches(raw, dummyHash) }
    }

    fun needsRehash(hash: String): Boolean = encoder.upgradeEncoding(hash)

    private inline fun <T> gated(block: () -> T): T {
        if (!gate.enter()) refuse()
        try {
            return block()
        } finally {
            gate.exit()
        }
    }

    private fun refuse(): Nothing {
        rejected.increment()
        throw ServiceUnavailableException("Too many sign-ins are being processed; retry in a few seconds", "AUTH_BUSY", retryAfterSeconds = 5)
    }
}

/**
 * At most [maxConcurrent] holders, at most [maxWaiting] waiters (beyond that, [enter] refuses at once), each waiting
 * at most [maxWait]. Fair, so waiters are served in arrival order.
 */
internal class BoundedGate(private val maxConcurrent: Int, private val maxWaiting: Int, maxWait: Duration) {
    private val permits = Semaphore(maxConcurrent, true)
    private val queued = AtomicInteger()
    private val maxWaitNanos = maxWait.toNanos()

    val waiting: Int get() = queued.get()
    val active: Int get() = maxConcurrent - permits.availablePermits()

    /** True when the caller holds a slot and must call [exit]; false when refused. */
    fun enter(): Boolean {
        if (permits.tryAcquire(0, TimeUnit.NANOSECONDS)) return true // honours fairness, unlike tryAcquire()
        if (queued.incrementAndGet() > maxWaiting) {
            queued.decrementAndGet()
            return false
        }
        return try {
            permits.tryAcquire(maxWaitNanos, TimeUnit.NANOSECONDS)
        } catch (e: InterruptedException) {
            Thread.currentThread().interrupt()
            false
        } finally {
            queued.decrementAndGet()
        }
    }

    fun exit() = permits.release()
}
