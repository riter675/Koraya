package com.fincore.identity

import com.fincore.identity.infrastructure.Argon2Properties
import com.fincore.identity.infrastructure.BoundedGate
import com.fincore.identity.infrastructure.PasswordHasher
import com.fincore.shared.domain.ServiceUnavailableException
import io.micrometer.core.instrument.simple.SimpleMeterRegistry
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.time.Duration
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

class PasswordHashingGateTest {

    @Test
    fun `admits up to the limit, queues a bounded number, refuses the rest`() {
        val gate = BoundedGate(maxConcurrent = 1, maxWaiting = 1, maxWait = Duration.ofSeconds(10))
        val pool = Executors.newFixedThreadPool(2)
        try {
            assertThat(gate.enter()).isTrue() // holder
            val waiterEntered = pool.submit<Boolean> { gate.enter().also { if (it) gate.exit() } }
            waitUntil { gate.waiting == 1 }

            // The queue is full: refused at once, without waiting 10 s.
            val start = System.nanoTime()
            assertThat(gate.enter()).isFalse()
            assertThat(Duration.ofNanos(System.nanoTime() - start)).isLessThan(Duration.ofSeconds(1))

            gate.exit()
            assertThat(waiterEntered.get(5, TimeUnit.SECONDS)).isTrue()
            assertThat(gate.waiting).isZero()
            assertThat(gate.active).isZero()
        } finally {
            pool.shutdownNow()
        }
    }

    @Test
    fun `a waiter gives up after the maximum wait`() {
        val gate = BoundedGate(maxConcurrent = 1, maxWaiting = 5, maxWait = Duration.ofMillis(150))
        assertThat(gate.enter()).isTrue()
        val start = System.nanoTime()
        assertThat(gate.enter()).isFalse()
        assertThat(Duration.ofNanos(System.nanoTime() - start)).isGreaterThanOrEqualTo(Duration.ofMillis(140))
        assertThat(gate.waiting).isZero()
        gate.exit()
        assertThat(gate.enter()).isTrue()
    }

    @Test
    fun `the slot is released after each use, including a failed verification`() {
        // One slot and no waiting allowed: a leaked slot would make the second call fail.
        val hasher = PasswordHasher(cheap(maxConcurrent = 1, maxWaiting = 1, maxWait = Duration.ZERO), SimpleMeterRegistry())
        repeat(3) { assertThat(hasher.matches("x", "not-an-argon2-hash")).isFalse() }
        assertThat(hasher.matches("x", hasher.hash("x"))).isTrue()
    }

    @Test
    fun `hashing and verification still work behind the gate and saturation answers 503 with a retry delay`() {
        val meters = SimpleMeterRegistry()
        val hasher = PasswordHasher(cheap(maxConcurrent = 1, maxWaiting = 1, maxWait = Duration.ofMillis(50)), meters)
        val hash = hasher.hash("correct horse battery staple")
        assertThat(hasher.matches("correct horse battery staple", hash)).isTrue()
        assertThat(hasher.matches("wrong", hash)).isFalse()

        // Saturate: many threads verify at once with a slow (default-cost) hash; with one slot and one waiter, some
        // must be refused, and every refusal is the documented 503.
        val slow = PasswordHasher(Argon2Properties(maxConcurrent = 1, maxWaiting = 1, maxWait = Duration.ofMillis(20)), meters)
        val slowHash = slow.hash("p")
        val start = CountDownLatch(1)
        val pool = Executors.newFixedThreadPool(8)
        try {
            val results = (1..8).map {
                pool.submit<Throwable?> {
                    start.await()
                    runCatching { slow.matches("p", slowHash) }.exceptionOrNull()
                }
            }
            start.countDown()
            val failures = results.mapNotNull { it.get(30, TimeUnit.SECONDS) }
            assertThat(failures).isNotEmpty()
            assertThat(failures).allSatisfy {
                assertThat(it).isInstanceOf(ServiceUnavailableException::class.java)
                assertThat((it as ServiceUnavailableException).code).isEqualTo("AUTH_BUSY")
                assertThat(it.retryAfterSeconds).isEqualTo(5L)
            }
            assertThat(meters.counter("fincore.auth.hashing.rejected").count()).isEqualTo(failures.size.toDouble())
        } finally {
            pool.shutdownNow()
        }
    }

    private fun cheap(maxConcurrent: Int, maxWaiting: Int = 0, maxWait: Duration = Duration.ofSeconds(5)) =
        Argon2Properties(memoryKib = 1024, iterations = 1, maxConcurrent = maxConcurrent, maxWaiting = maxWaiting, maxWait = maxWait)

    private fun waitUntil(condition: () -> Boolean) {
        val deadline = System.nanoTime() + Duration.ofSeconds(5).toNanos()
        while (!condition()) {
            check(System.nanoTime() < deadline) { "condition not reached" }
            Thread.sleep(5)
        }
    }
}
