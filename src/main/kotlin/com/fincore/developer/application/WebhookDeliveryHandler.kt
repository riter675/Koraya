package com.fincore.developer.application

import com.fincore.audit.application.AuditEntry
import com.fincore.audit.application.AuditOutcome
import com.fincore.audit.application.AuditService
import com.fincore.developer.domain.BlockedTargetException
import com.fincore.developer.domain.WebhookSignature
import com.fincore.developer.domain.WebhookTargetPolicy
import com.fincore.shared.infrastructure.FieldEncryptor
import com.fincore.shared.infrastructure.Json
import com.fincore.shared.outbox.NonRetryableEventException
import com.fincore.shared.outbox.OutboxEvent
import com.fincore.shared.outbox.OutboxHandler
import com.fincore.shared.outbox.OutboxProperties
import io.micrometer.core.instrument.MeterRegistry
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Component
import org.springframework.transaction.support.TransactionTemplate
import java.net.URI
import java.time.Clock
import java.util.UUID

/** Outcome of one HTTP attempt: [statusCode] null when no response was received. */
data class SendResult(val statusCode: Int?, val error: String?) {
    val success: Boolean get() = statusCode != null && statusCode in 200..299
}

/**
 * Port for the HTTP call. Implementations connect only to [addresses], the ones the SSRF policy has just checked
 * (never resolving [url]'s host again), and must not follow redirects.
 */
interface WebhookSender {
    fun send(url: URI, addresses: List<java.net.InetAddress>, headers: Map<String, String>, body: String): SendResult
}

/**
 * Delivers one webhook (outbox event `webhook.delivery`). At-least-once: receivers deduplicate on
 * `Fincore-Event-Id`. The target is re-checked against the SSRF policy right before sending; a refused
 * target is not retried. Failures are retried by the outbox with exponential backoff and jitter; after the
 * last attempt the delivery is DEAD. An endpoint failing [WebhookProperties.disableAfterFailures] attempts in
 * a row is disabled.
 */
@Component
class WebhookDeliveryHandler(
    private val jdbc: JdbcClient,
    @Qualifier("requiresNewTransactionTemplate") private val tx: TransactionTemplate,
    private val encryptor: FieldEncryptor,
    private val sender: WebhookSender,
    private val audit: AuditService,
    private val props: WebhookProperties,
    private val outboxProps: OutboxProperties,
    private val clock: Clock,
    private val meters: MeterRegistry,
) : OutboxHandler {
    override val eventType = WebhookService.DELIVERY_EVENT
    private val policy = WebhookTargetPolicy(props.allowLoopbackHttp, props.allowedPorts.toSet())

    private data class Target(
        val deliveryId: UUID, val orgId: UUID, val endpointId: UUID, val eventId: UUID, val eventType: String, val body: String,
        val deliveryStatus: String, val url: String, val endpointStatus: String, val secret: ByteArray,
    )

    override fun handle(event: OutboxEvent) {
        val deliveryId = UUID.fromString(Json.mapper.readTree(event.payload).get("deliveryId").asString())
        val t = jdbc.sql(
            """
            SELECT d.id, d.organization_id, d.endpoint_id, d.event_id, d.event_type, d.body, d.status, e.url, e.status AS endpoint_status, e.secret_encrypted
            FROM webhook_delivery d JOIN webhook_endpoint e ON e.id = d.endpoint_id AND e.organization_id = d.organization_id
            WHERE d.id = :id
            """.trimIndent(),
        ).param("id", deliveryId).query { rs, _ ->
            Target(rs.getObject(1, UUID::class.java), rs.getObject(2, UUID::class.java), rs.getObject(3, UUID::class.java), rs.getObject(4, UUID::class.java),
                rs.getString(5), rs.getString(6), rs.getString(7), rs.getString(8), rs.getString(9), rs.getBytes(10))
        }.optional().orElse(null) ?: return
        if (t.deliveryStatus == "SUCCEEDED" || t.deliveryStatus == "DEAD") return // duplicate outbox delivery
        if (t.endpointStatus != "ACTIVE") {
            finishDead(t, null, "Endpoint ${t.endpointStatus.lowercase()}")
            return
        }

        val uri = URI(t.url)
        val addresses = try {
            policy.check(policy.parse(t.url))
        } catch (e: com.fincore.shared.domain.ValidationException) {
            finishDead(t, null, "Target refused: ${e.message}")
            throw NonRetryableEventException("webhook target refused")
        } catch (e: BlockedTargetException) {
            finishDead(t, null, "Target refused: ${e.message}")
            throw NonRetryableEventException("webhook target refused")
        }

        val timestamp = clock.instant().epochSecond
        val secret = String(encryptor.decrypt(t.secret, WebhookService.secretContext(t.endpointId)), Charsets.UTF_8)
        val headers = mapOf(
            "Content-Type" to "application/json",
            "User-Agent" to "Fincore-Webhooks/1",
            "Fincore-Event-Id" to t.eventId.toString(),
            "Fincore-Event-Type" to t.eventType,
            "Fincore-Delivery-Id" to t.deliveryId.toString(),
            "Fincore-Signature" to WebhookSignature.header(secret, timestamp, t.body),
        )
        val result = try { sender.send(uri, addresses, headers, t.body) } catch (e: Exception) { SendResult(null, e.javaClass.simpleName) }

        if (result.success) {
            tx.executeWithoutResult {
                jdbc.sql(
                    """
                    UPDATE webhook_delivery SET status = 'SUCCEEDED', attempts = attempts + 1, last_status_code = :c, last_error = NULL,
                           last_attempt_at = now(), delivered_at = now() WHERE id = :id
                    """.trimIndent(),
                ).param("c", result.statusCode).param("id", t.deliveryId).update()
                jdbc.sql("UPDATE webhook_endpoint SET consecutive_failures = 0 WHERE id = :e").param("e", t.endpointId).update()
            }
            meters.counter("fincore.webhook.delivery", "result", "success").increment()
            return
        }

        val last = event.attempts >= outboxProps.maxAttempts
        val error = (result.error ?: "HTTP ${result.statusCode}").take(500)
        tx.executeWithoutResult {
            jdbc.sql(
                """
                UPDATE webhook_delivery SET status = :st, attempts = attempts + 1, last_status_code = :c, last_error = :err, last_attempt_at = now()
                WHERE id = :id
                """.trimIndent(),
            ).param("st", if (last) "DEAD" else "FAILED").param("c", result.statusCode).param("err", error).param("id", t.deliveryId).update()
            val failures = jdbc.sql("UPDATE webhook_endpoint SET consecutive_failures = consecutive_failures + 1 WHERE id = :e RETURNING consecutive_failures")
                .param("e", t.endpointId).query(Int::class.java).single()
            if (failures >= props.disableAfterFailures) {
                val n = jdbc.sql(
                    """
                    UPDATE webhook_endpoint SET status = 'DISABLED', disabled_reason = :r, updated_at = now(), version = version + 1
                    WHERE id = :e AND status = 'ACTIVE'
                    """.trimIndent(),
                ).param("r", "Disabled after $failures consecutive failed attempts").param("e", t.endpointId).update()
                if (n == 1) {
                    audit.record(AuditEntry("webhook.auto_disabled", AuditOutcome.FAILURE, organizationId = t.orgId, objectType = "webhook",
                        objectId = t.endpointId.toString(), metadata = mapOf("consecutiveFailures" to failures)))
                }
            }
        }
        meters.counter("fincore.webhook.delivery", "result", if (last) "dead" else "retry").increment()
        throw if (last) NonRetryableEventException("webhook delivery failed: $error") else IllegalStateException("webhook delivery failed: $error")
    }

    private fun finishDead(t: Target, code: Int?, error: String) {
        tx.executeWithoutResult {
            jdbc.sql("UPDATE webhook_delivery SET status = 'DEAD', last_status_code = :c, last_error = :err, last_attempt_at = now() WHERE id = :id")
                .param("c", code).param("err", error.take(500)).param("id", t.deliveryId).update()
        }
        meters.counter("fincore.webhook.delivery", "result", "dead").increment()
    }
}
