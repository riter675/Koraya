package com.fincore.shared

import com.fincore.shared.domain.ConflictException
import com.fincore.shared.domain.ValidationException
import com.fincore.shared.idempotency.IdempotencyService
import com.fincore.shared.idempotency.StoredResponse
import com.fincore.support.IntegrationTest
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import org.springframework.beans.factory.annotation.Autowired
import java.util.UUID
import java.util.concurrent.Callable
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicInteger

class OutboxAndIdempotencyIT : IntegrationTest() {
    @Autowired lateinit var idempotency: IdempotencyService

    /** Event id captured before delivery (the payload is scrubbed once delivered). */
    private fun eventIdFor(email: String): Long = jdbc.sql(
        "SELECT id FROM outbox_event WHERE event_type = 'notification.email.requested' AND payload->>'to' = :e",
    ).param("e", email).query(Long::class.java).single()!!

    private fun emailEvent(id: Long) = jdbc.sql("SELECT status, attempts, available_at > now() AS delayed FROM outbox_event WHERE id = :id")
        .param("id", id).query { rs, _ -> Triple(rs.getString(1), rs.getInt(2), rs.getBoolean(3)) }.single()

    @Test
    fun `failed delivery is retried with backoff, then succeeds`() {
        val email = api.uniqueEmail()
        mail.failFor[email] = 1
        api.register(email)
        val id = eventIdFor(email)
        outbox.drain()
        val (status, attempts, _) = emailEvent(id)
        assertThat(status).isEqualTo("PENDING")
        assertThat(attempts).isEqualTo(1)
        assertThat(mail.lastTo(email)).isNull()
        jdbc.sql("UPDATE outbox_event SET available_at = now() WHERE id = :id").param("id", id).update()
        outbox.drain()
        assertThat(emailEvent(id).first).isEqualTo("DONE")
        assertThat(mail.lastTo(email)).isNotNull()
    }

    @Test
    fun `event goes to dead letter after max attempts and keeps the error`() {
        val email = api.uniqueEmail()
        mail.failFor[email] = 100
        api.register(email)
        val id = eventIdFor(email)
        repeat(8) {
            jdbc.sql("UPDATE outbox_event SET available_at = now() WHERE id = :id AND status = 'PENDING'").param("id", id).update()
            outbox.drain()
        }
        assertThat(emailEvent(id).first).isEqualTo("DEAD")
        assertThat(emailEvent(id).second).isEqualTo(8)
        val err = jdbc.sql("SELECT last_error FROM outbox_event WHERE id = :id").param("id", id).query(String::class.java).single()
        assertThat(err).contains("simulated SMTP outage")
    }

    @Test
    fun `backoff grows exponentially with jitter and is capped`() {
        repeat(50) {
            assertThat(outbox.backoffMillis(1)).isBetween(0L, 1_000L)
            assertThat(outbox.backoffMillis(4)).isBetween(0L, 8_000L)
            assertThat(outbox.backoffMillis(30)).isBetween(0L, 300_000L)
        }
    }

    @Test
    fun `concurrent requests with one idempotency key execute the operation once`() {
        val principal = UUID.randomUUID()
        val key = "key-" + UUID.randomUUID()
        val executions = AtomicInteger()
        val pool = Executors.newFixedThreadPool(10)
        val start = CountDownLatch(1)
        val futures = (1..10).map {
            pool.submit(Callable {
                start.await()
                runCatching {
                    idempotency.execute("test.op", principal, key, "same-body") {
                        executions.incrementAndGet()
                        Thread.sleep(200)
                        StoredResponse(201, """{"ok":true}""")
                    }
                }
            })
        }
        start.countDown()
        val results = futures.map { it.get() }
        pool.shutdown()
        assertThat(executions.get()).isEqualTo(1)
        assertThat(results.filter { it.isSuccess }.map { it.getOrThrow().status }).allMatch { it == 201 }
        assertThat(results.mapNotNull { it.exceptionOrNull() }).allMatch { it is ConflictException }
        val replay = idempotency.execute("test.op", principal, key, "same-body") { error("must not run") }
        assertThat(replay.replayed).isTrue()
        assertThrows<ValidationException> { idempotency.execute("test.op", principal, key, "other-body") { error("must not run") } }
    }

    @Test
    fun `failed operation releases the key so the client can retry`() {
        val principal = UUID.randomUUID()
        val key = "key-" + UUID.randomUUID()
        assertThrows<IllegalStateException> { idempotency.execute("test.op", principal, key, "b") { error("boom") } }
        val ok = idempotency.execute("test.op", principal, key, "b") { StoredResponse(200, "{}") }
        assertThat(ok.replayed).isFalse()
    }

    @Test
    fun `keys are scoped per principal and validated`() {
        val key = "shared-key-123"
        idempotency.execute("test.op", UUID.randomUUID(), key, "a") { StoredResponse(200, "{}") }
        val other = idempotency.execute("test.op", UUID.randomUUID(), key, "b") { StoredResponse(200, "{}") }
        assertThat(other.replayed).isFalse()
        assertThrows<ValidationException> { idempotency.execute("test.op", UUID.randomUUID(), "bad key!", "a") { StoredResponse(200, "{}") } }
    }
}
