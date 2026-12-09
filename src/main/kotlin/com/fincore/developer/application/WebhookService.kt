package com.fincore.developer.application

import com.fincore.audit.application.AuditEntry
import com.fincore.audit.application.AuditService
import com.fincore.authorization.AccessGuard
import com.fincore.authorization.Permission
import com.fincore.developer.domain.BlockedTargetException
import com.fincore.developer.domain.WebhookEvents
import com.fincore.developer.domain.WebhookTargetPolicy
import com.fincore.shared.domain.BusinessRuleException
import com.fincore.shared.domain.ConflictException
import com.fincore.shared.domain.NotFoundException
import com.fincore.shared.domain.ValidationException
import com.fincore.shared.events.IntegrationEvents
import com.fincore.shared.infrastructure.FieldEncryptor
import com.fincore.shared.infrastructure.Json
import com.fincore.shared.infrastructure.TokenGenerator
import com.fincore.shared.outbox.OutboxPublisher
import com.fincore.shared.paging.PageRequest
import com.fincore.shared.paging.PageResponse
import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Propagation
import org.springframework.transaction.annotation.Transactional
import java.sql.ResultSet
import java.time.Instant
import java.time.temporal.ChronoUnit
import java.util.LinkedHashMap
import java.util.UUID

@ConfigurationProperties(prefix = "fincore.webhooks")
data class WebhookProperties(
    /** Development/test only: admits http:// and loopback targets. Must stay false in production. */
    val allowLoopbackHttp: Boolean = false,
    val maxEndpointsPerOrganization: Int = 10,
    /** Consecutive failed attempts (all deliveries) after which an endpoint is disabled. */
    val disableAfterFailures: Int = 50,
    val connectTimeoutMillis: Long = 5_000,
    /** One deadline for connect, TLS handshake, sending and reading the status line. */
    val requestTimeoutMillis: Long = 10_000,
    /** Destination ports a webhook URL may use (outbound port restriction). Loopback targets in development are exempt. */
    val allowedPorts: List<Int> = listOf(443),
)

data class WebhookView(
    val id: UUID, val url: String, val description: String?, val eventTypes: List<String>, val status: String, val disabledReason: String?,
    val consecutiveFailures: Int, val createdBy: UUID, val createdAt: Instant, val updatedAt: Instant, val version: Long,
)

data class CreatedWebhook(val webhook: WebhookView, val secret: String)
data class RotatedSecret(val id: UUID, val secret: String)

data class WebhookInput(val url: String, val description: String?, val eventTypes: List<String>)
data class WebhookPatch(val url: String?, val description: String?, val eventTypes: List<String>?, val status: String?)

data class DeliveryView(
    val id: UUID, val endpointId: UUID, val eventId: UUID, val eventType: String, val status: String, val attempts: Int,
    val lastStatusCode: Int?, val lastError: String?, val createdAt: Instant, val lastAttemptAt: Instant?, val deliveredAt: Instant?,
)

/**
 * Webhook endpoints and fan-out (DEV-002). Each business event becomes one delivery row per subscribed
 * ACTIVE endpoint plus one outbox event, in the business transaction; [WebhookDeliveryHandler] sends it.
 */
@Service
class WebhookService(
    private val jdbc: JdbcClient,
    private val guard: AccessGuard,
    private val audit: AuditService,
    private val tokens: TokenGenerator,
    private val encryptor: FieldEncryptor,
    private val outbox: OutboxPublisher,
    private val props: WebhookProperties,
) : IntegrationEvents {
    private val policy = WebhookTargetPolicy(props.allowLoopbackHttp, props.allowedPorts.toSet())

    @Transactional
    fun create(orgId: UUID, input: WebhookInput): CreatedWebhook {
        val access = guard.require(orgId, Permission.WEBHOOK_MANAGE)
        val url = checkedUrl(input.url)
        val types = eventTypes(input.eventTypes)
        val description = description(input.description)
        val count = jdbc.sql("SELECT count(*) FROM webhook_endpoint WHERE organization_id = :org AND status <> 'DELETED'")
            .param("org", orgId).query(Long::class.java).single()
        if (count >= props.maxEndpointsPerOrganization) {
            throw BusinessRuleException("At most ${props.maxEndpointsPerOrganization} webhook endpoints per organization", "TOO_MANY_WEBHOOKS")
        }
        val secret = tokens.token("whsec_")
        val id = UUID.randomUUID()
        jdbc.sql(
            """
            INSERT INTO webhook_endpoint (id, organization_id, url, description, event_types, secret_encrypted, status, created_by)
            VALUES (:id, :org, :url, :d, CAST(:types AS text[]), :secret, 'ACTIVE', :by)
            """.trimIndent(),
        ).param("id", id).param("org", orgId).param("url", url).param("d", description).param("types", pgArray(types))
            .param("secret", encryptor.encrypt(secret.toByteArray(Charsets.UTF_8), secretContext(id))).param("by", access.userId).update()
        audit.record(AuditEntry("webhook.created", actorUserId = access.userId, organizationId = orgId, objectType = "webhook", objectId = id.toString(),
            metadata = mapOf("host" to java.net.URI(url).host, "eventTypes" to types)))
        return CreatedWebhook(load(orgId, id), secret)
    }

    @Transactional(readOnly = true)
    fun list(orgId: UUID): List<WebhookView> {
        guard.require(orgId, Permission.WEBHOOK_MANAGE)
        return jdbc.sql("SELECT * FROM webhook_endpoint WHERE organization_id = :org AND status <> 'DELETED' ORDER BY created_at")
            .param("org", orgId).query { rs, _ -> map(rs) }.list()
    }

    @Transactional(readOnly = true)
    fun get(orgId: UUID, id: UUID): WebhookView {
        guard.require(orgId, Permission.WEBHOOK_MANAGE)
        return load(orgId, id)
    }

    /** Optimistic locking with the version from `If-Match`. Re-enabling resets the failure counter. */
    @Transactional
    fun update(orgId: UUID, id: UUID, patch: WebhookPatch, expectedVersion: Long): WebhookView {
        val access = guard.require(orgId, Permission.WEBHOOK_MANAGE)
        val current = load(orgId, id)
        val url = patch.url?.let { checkedUrl(it) } ?: current.url
        val types = patch.eventTypes?.let { eventTypes(it) } ?: current.eventTypes
        val description = if (patch.description != null) description(patch.description) else current.description
        val status = patch.status?.let {
            if (it !in setOf("ACTIVE", "DISABLED")) throw ValidationException("status must be ACTIVE or DISABLED", fieldErrors = mapOf("status" to "ACTIVE or DISABLED"))
            it
        } ?: current.status
        val reenabled = status == "ACTIVE" && current.status != "ACTIVE"
        val n = jdbc.sql(
            """
            UPDATE webhook_endpoint SET url = :url, description = :d, event_types = CAST(:types AS text[]), status = :st,
                   disabled_reason = CASE WHEN :st = 'ACTIVE' THEN NULL WHEN :st <> status THEN 'Disabled by a user' ELSE disabled_reason END,
                   consecutive_failures = CASE WHEN :reenabled THEN 0 ELSE consecutive_failures END,
                   updated_at = now(), version = version + 1
            WHERE id = :id AND organization_id = :org AND version = :v AND status <> 'DELETED'
            """.trimIndent(),
        ).param("url", url).param("d", description).param("types", pgArray(types)).param("st", status).param("reenabled", reenabled)
            .param("id", id).param("org", orgId).param("v", expectedVersion).update()
        if (n == 0) throw ConflictException("The webhook was modified concurrently. Reload and retry.", "CONCURRENT_MODIFICATION")
        audit.record(AuditEntry("webhook.updated", actorUserId = access.userId, organizationId = orgId, objectType = "webhook", objectId = id.toString(),
            metadata = mapOf("host" to java.net.URI(url).host, "eventTypes" to types, "status" to status)))
        return load(orgId, id)
    }

    /** Soft delete: the delivery log is kept; no further deliveries are made. */
    @Transactional
    fun delete(orgId: UUID, id: UUID) {
        val access = guard.require(orgId, Permission.WEBHOOK_MANAGE)
        load(orgId, id)
        jdbc.sql("UPDATE webhook_endpoint SET status = 'DELETED', updated_at = now(), version = version + 1 WHERE id = :id AND organization_id = :org")
            .param("id", id).param("org", orgId).update()
        audit.record(AuditEntry("webhook.deleted", actorUserId = access.userId, organizationId = orgId, objectType = "webhook", objectId = id.toString()))
    }

    /** The previous secret stops working at once: deliveries still queued are signed with the new one. */
    @Transactional
    fun rotateSecret(orgId: UUID, id: UUID): RotatedSecret {
        val access = guard.require(orgId, Permission.WEBHOOK_MANAGE)
        load(orgId, id)
        val secret = tokens.token("whsec_")
        jdbc.sql("UPDATE webhook_endpoint SET secret_encrypted = :s, updated_at = now(), version = version + 1 WHERE id = :id AND organization_id = :org")
            .param("s", encryptor.encrypt(secret.toByteArray(Charsets.UTF_8), secretContext(id))).param("id", id).param("org", orgId).update()
        audit.record(AuditEntry("webhook.secret_rotated", actorUserId = access.userId, organizationId = orgId, objectType = "webhook", objectId = id.toString()))
        return RotatedSecret(id, secret)
    }

    /** Sends a `webhook.ping` to one endpoint, whatever its subscriptions (it must be ACTIVE). */
    @Transactional
    fun ping(orgId: UUID, id: UUID): DeliveryView {
        val access = guard.require(orgId, Permission.WEBHOOK_MANAGE)
        val endpoint = load(orgId, id)
        if (endpoint.status != "ACTIVE") throw BusinessRuleException("The webhook is not active", "WEBHOOK_DISABLED")
        val deliveryId = enqueue(orgId, listOf(id), WebhookEvents.PING, mapOf("webhookId" to id.toString())).single()
        audit.record(AuditEntry("webhook.pinged", actorUserId = access.userId, organizationId = orgId, objectType = "webhook", objectId = id.toString()))
        return loadDelivery(orgId, id, deliveryId)
    }

    @Transactional(readOnly = true)
    fun deliveries(orgId: UUID, id: UUID, status: String?, page: PageRequest): PageResponse<DeliveryView> {
        guard.require(orgId, Permission.WEBHOOK_MANAGE)
        load(orgId, id)
        if (status != null && status !in setOf("PENDING", "FAILED", "SUCCEEDED", "DEAD")) throw ValidationException("Unknown delivery status")
        val filter = if (status != null) "AND status = :st" else ""
        val total = jdbc.sql("SELECT count(*) FROM webhook_delivery WHERE endpoint_id = :e AND organization_id = :org $filter")
            .param("e", id).param("org", orgId).apply { if (status != null) param("st", status) }.query(Long::class.java).single()
        val items = jdbc.sql("SELECT * FROM webhook_delivery WHERE endpoint_id = :e AND organization_id = :org $filter ORDER BY created_at DESC, id LIMIT :l OFFSET :o")
            .param("e", id).param("org", orgId).param("l", page.size).param("o", page.offset).apply { if (status != null) param("st", status) }
            .query { rs, _ -> mapDelivery(rs) }.list()
        return PageResponse.of(items, page, total)
    }

    /** Queues a DEAD delivery again (same event id and body, fresh retry budget). */
    @Transactional
    fun redeliver(orgId: UUID, id: UUID, deliveryId: UUID): DeliveryView {
        val access = guard.require(orgId, Permission.WEBHOOK_MANAGE)
        val endpoint = load(orgId, id)
        if (endpoint.status != "ACTIVE") throw BusinessRuleException("The webhook is not active", "WEBHOOK_DISABLED")
        val n = jdbc.sql("UPDATE webhook_delivery SET status = 'PENDING' WHERE id = :d AND endpoint_id = :e AND organization_id = :org AND status = 'DEAD'")
            .param("d", deliveryId).param("e", id).param("org", orgId).update()
        if (n == 0) {
            loadDelivery(orgId, id, deliveryId)
            throw ConflictException("Only DEAD deliveries can be redelivered", "INVALID_DELIVERY_STATE")
        }
        outbox.publish(DELIVERY_EVENT, "webhook_delivery", deliveryId.toString(), orgId, mapOf("deliveryId" to deliveryId.toString()))
        audit.record(AuditEntry("webhook.redelivered", actorUserId = access.userId, organizationId = orgId, objectType = "webhook_delivery",
            objectId = deliveryId.toString()))
        return loadDelivery(orgId, id, deliveryId)
    }

    // ---------------- fan-out ----------------

    @Transactional(propagation = Propagation.MANDATORY)
    override fun publish(organizationId: UUID, type: String, data: Map<String, Any?>) {
        require(type in WebhookEvents.SUBSCRIBABLE) { "Unknown integration event $type" }
        val endpoints = jdbc.sql("SELECT id FROM webhook_endpoint WHERE organization_id = :org AND status = 'ACTIVE' AND :t = ANY(event_types)")
            .param("org", organizationId).param("t", type).query(UUID::class.java).list().filterNotNull()
        if (endpoints.isNotEmpty()) enqueue(organizationId, endpoints, type, data)
    }

    private fun enqueue(orgId: UUID, endpointIds: List<UUID>, type: String, data: Map<String, Any?>): List<UUID> {
        val eventId = UUID.randomUUID()
        val envelope = LinkedHashMap<String, Any?>().apply {
            put("id", eventId.toString()); put("type", type); put("apiVersion", WebhookEvents.API_VERSION)
            put("createdAt", Instant.now().truncatedTo(ChronoUnit.MILLIS).toString()); put("organizationId", orgId.toString()); put("data", data)
        }
        val body = Json.write(envelope)
        return endpointIds.map { endpointId ->
            val deliveryId = UUID.randomUUID()
            jdbc.sql(
                """
                INSERT INTO webhook_delivery (id, organization_id, endpoint_id, event_id, event_type, body, status)
                VALUES (:id, :org, :e, :ev, :t, :body, 'PENDING')
                """.trimIndent(),
            ).param("id", deliveryId).param("org", orgId).param("e", endpointId).param("ev", eventId).param("t", type).param("body", body).update()
            outbox.publish(DELIVERY_EVENT, "webhook_delivery", deliveryId.toString(), orgId, mapOf("deliveryId" to deliveryId.toString()))
            deliveryId
        }
    }

    // ---------------- helpers ----------------

    /** Encryption context of a signing secret: the ciphertext is valid only in this endpoint's row (ADR-0021). */
    private fun secretContext(id: UUID) = Companion.secretContext(id)

    private fun checkedUrl(raw: String): String {
        val uri = policy.parse(raw)
        try {
            policy.check(uri)
        } catch (e: BlockedTargetException) {
            throw ValidationException("Webhook target refused: ${e.message}", code = "INVALID_WEBHOOK_URL", fieldErrors = mapOf("url" to (e.message ?: "refused")))
        }
        return uri.toString()
    }

    private fun eventTypes(types: List<String>): List<String> {
        if (types.isEmpty()) throw ValidationException("eventTypes must not be empty", code = "INVALID_EVENT_TYPE")
        types.firstOrNull { it !in WebhookEvents.SUBSCRIBABLE }?.let { throw ValidationException("Unknown event type ${it.take(60)}", code = "INVALID_EVENT_TYPE") }
        return types.distinct().sorted()
    }

    private fun description(d: String?): String? {
        val clean = d?.trim()?.takeIf { it.isNotEmpty() }
        if ((clean?.length ?: 0) > 200) throw ValidationException("description must be at most 200 characters")
        return clean
    }

    private fun pgArray(values: List<String>) = "{" + values.joinToString(",") + "}"

    private fun load(orgId: UUID, id: UUID): WebhookView =
        jdbc.sql("SELECT * FROM webhook_endpoint WHERE id = :id AND organization_id = :org AND status <> 'DELETED'").param("id", id).param("org", orgId)
            .query { rs, _ -> map(rs) }.optional().orElseThrow { NotFoundException("Webhook not found") }

    private fun loadDelivery(orgId: UUID, endpointId: UUID, id: UUID): DeliveryView =
        jdbc.sql("SELECT * FROM webhook_delivery WHERE id = :id AND endpoint_id = :e AND organization_id = :org")
            .param("id", id).param("e", endpointId).param("org", orgId)
            .query { rs, _ -> mapDelivery(rs) }.optional().orElseThrow { NotFoundException("Delivery not found") }

    private fun map(rs: ResultSet): WebhookView {
        @Suppress("UNCHECKED_CAST")
        val types = (rs.getArray("event_types").array as Array<String>).toList()
        return WebhookView(
            rs.getObject("id", UUID::class.java), rs.getString("url"), rs.getString("description"), types, rs.getString("status"),
            rs.getString("disabled_reason"), rs.getInt("consecutive_failures"), rs.getObject("created_by", UUID::class.java),
            rs.getTimestamp("created_at").toInstant(), rs.getTimestamp("updated_at").toInstant(), rs.getLong("version"),
        )
    }

    private fun mapDelivery(rs: ResultSet) = DeliveryView(
        rs.getObject("id", UUID::class.java), rs.getObject("endpoint_id", UUID::class.java), rs.getObject("event_id", UUID::class.java),
        rs.getString("event_type"), rs.getString("status"), rs.getInt("attempts"), rs.getObject("last_status_code") as Int?, rs.getString("last_error"),
        rs.getTimestamp("created_at").toInstant(), rs.getTimestamp("last_attempt_at")?.toInstant(), rs.getTimestamp("delivered_at")?.toInstant(),
    )

    companion object {
        const val DELIVERY_EVENT = "webhook.delivery"
        fun secretContext(endpointId: UUID) = "webhook_endpoint.secret_encrypted:$endpointId"
    }
}
