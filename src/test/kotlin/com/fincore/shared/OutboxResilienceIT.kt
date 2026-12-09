package com.fincore.shared

import com.fincore.shared.outbox.OutboxProperties
import com.fincore.support.IntegrationTest
import com.fincore.support.ScriptedOutboxHandler
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/** Outbox behaviour under concurrency, crashes, slow workers and poison messages (ADR-0004 at-least-once). */
class OutboxResilienceIT : IntegrationTest() {
    @Autowired lateinit var handler: ScriptedOutboxHandler
    @Autowired lateinit var props: OutboxProperties
    @Autowired lateinit var metrics: com.fincore.shared.outbox.OutboxMetrics
    @Autowired lateinit var meters: io.micrometer.core.instrument.MeterRegistry

    private fun enqueue(script: String): Pair<Long, UUID> {
        val eventId = UUID.randomUUID()
        val id = adminJdbc.sql(
            "INSERT INTO outbox_event (event_id, event_type, aggregate_type, aggregate_id, payload) VALUES (:e, 'test.scripted', 'test', :s, '{}'::jsonb) RETURNING id",
        ).param("e", eventId).param("s", script).query(Long::class.java).single()!!
        return id to eventId
    }

    private fun state(id: Long) = adminJdbc.sql("SELECT status, attempts FROM outbox_event WHERE id = :id").param("id", id)
        .query { rs, _ -> rs.getString(1) to rs.getInt(2) }.single()

    @Test
    fun `concurrent workers deliver each event exactly once when no lease expires`() {
        val events = (1..150).map { enqueue("ok") }
        val pool = Executors.newFixedThreadPool(8)
        try {
            val start = CountDownLatch(1)
            val jobs = (1..8).map { pool.submit { start.await(); outbox.drain(maxRounds = 1000) } }
            start.countDown()
            jobs.forEach { it.get(120, TimeUnit.SECONDS) }
        } finally {
            pool.shutdownNow()
        }
        assertThat(events.map { state(it.first).first }).containsOnly("DONE")
        assertThat(events.map { handler.deliveries[it.second]?.get() }).containsOnly(1)
    }

    @Test
    fun `an event held by a crashed worker is claimed again once its lease expires`() {
        val (id, eventId) = enqueue("ok")
        // A worker claimed it (attempt 1) and died: the row stays PROCESSING with a lease.
        adminJdbc.sql("UPDATE outbox_event SET status = 'PROCESSING', attempts = 1, locked_until = now() + interval '1 hour' WHERE id = :id").param("id", id).update()
        outbox.drain()
        assertThat(state(id)).`as`("lease still valid: nobody else takes it").isEqualTo("PROCESSING" to 1)
        adminJdbc.sql("UPDATE outbox_event SET locked_until = now() - interval '1 second' WHERE id = :id").param("id", id).update()
        outbox.drain()
        assertThat(state(id)).isEqualTo("DONE" to 2)
        assertThat(handler.deliveries[eventId]?.get()).isEqualTo(1)
    }

    @Test
    fun `a worker that outlives its lease cannot overwrite the newer outcome`() {
        val script = "block:" + UUID.randomUUID()
        handler.gates[script] = CountDownLatch(1)
        handler.entered[script] = CountDownLatch(1)
        val (id, eventId) = enqueue(script)
        val slow = Executors.newSingleThreadExecutor()
        try {
            val first = slow.submit { outbox.drain() }
            assertThat(handler.entered.getValue(script).await(30, TimeUnit.SECONDS)).isTrue()
            // The slow worker's lease expires; another worker claims the event and delivers it.
            adminJdbc.sql("UPDATE outbox_event SET locked_until = now() - interval '1 second' WHERE id = :id").param("id", id).update()
            outbox.drain()
            assertThat(state(id)).isEqualTo("DONE" to 2)
            // The slow worker now fails: without fencing it would put the event back to PENDING for a third delivery.
            handler.gates.getValue(script).countDown()
            first.get(30, TimeUnit.SECONDS)
        } finally {
            slow.shutdownNow()
        }
        assertThat(state(id)).isEqualTo("DONE" to 2)
        outbox.drain()
        assertThat(handler.deliveries[eventId]?.get()).isEqualTo(2)
    }

    @Test
    fun `poison and unknown events go to dead letter at once without blocking the others`() {
        val poison = enqueue("poison")
        val ok = enqueue("ok")
        val unknown = UUID.randomUUID().let { e ->
            adminJdbc.sql("INSERT INTO outbox_event (event_id, event_type, aggregate_type, aggregate_id, payload) VALUES (:e, 'test.nobody', 'test', 'x', '{}'::jsonb) RETURNING id")
                .param("e", e).query(Long::class.java).single()!!
        }
        outbox.drain()
        assertThat(state(poison.first)).isEqualTo("DEAD" to 1)
        assertThat(state(unknown)).isEqualTo("DEAD" to 1)
        assertThat(state(ok.first).first).isEqualTo("DONE")
        assertThat(adminJdbc.sql("SELECT last_error FROM outbox_event WHERE id = :id").param("id", poison.first).query(String::class.java).single()).contains("unprocessable payload")
    }

    @Test
    fun `a retryable failure is rescheduled with backoff and dead-lettered after the last attempt`() {
        val (id, _) = enqueue("fail")
        outbox.drain()
        val delayed = adminJdbc.sql("SELECT status, available_at >= now() FROM outbox_event WHERE id = :id").param("id", id).query { rs, _ -> rs.getString(1) to rs.getBoolean(2) }.single()
        assertThat(delayed.first).isEqualTo("PENDING")
        repeat(props.maxAttempts) {
            adminJdbc.sql("UPDATE outbox_event SET available_at = now() WHERE id = :id AND status = 'PENDING'").param("id", id).update()
            outbox.drain()
        }
        assertThat(state(id)).isEqualTo("DEAD" to props.maxAttempts)
    }

    @Test
    fun `backlog gauges report waiting events and the age of the oldest due one`() {
        outbox.drain()
        val (due, _) = enqueue("ok")
        val (later, _) = enqueue("ok")
        adminJdbc.sql("UPDATE outbox_event SET available_at = now() - interval '10 minutes' WHERE id = :id").param("id", due).update()
        adminJdbc.sql("UPDATE outbox_event SET available_at = now() + interval '1 hour' WHERE id = :id").param("id", later).update()
        metrics.refresh()
        assertThat(meters.get("fincore.outbox.backlog").tag("status", "pending").gauge().value()).isGreaterThanOrEqualTo(2.0)
        assertThat(meters.get("fincore.outbox.overdue").gauge().value()).`as`("a retry scheduled later is not overdue").isBetween(590.0, 700.0)
        outbox.drain()
        adminJdbc.sql("DELETE FROM outbox_event WHERE id = :id").param("id", later).update()
        metrics.refresh()
        assertThat(meters.get("fincore.outbox.overdue").gauge().value()).isLessThan(5.0)
    }
}
