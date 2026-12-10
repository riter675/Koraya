package com.fincore.notifications

import com.fincore.audit.application.AuditEntry
import com.fincore.audit.application.AuditService
import com.fincore.shared.domain.ValidationException
import com.fincore.shared.infrastructure.Json
import com.fincore.shared.outbox.NonRetryableEventException
import com.fincore.shared.outbox.OutboxEvent
import com.fincore.shared.outbox.OutboxHandler
import com.fincore.shared.outbox.OutboxPublisher
import io.micrometer.core.instrument.MeterRegistry
import org.slf4j.LoggerFactory
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Component
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import tools.jackson.module.kotlin.readValue
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration
import java.util.UUID

@ConfigurationProperties(prefix = "fincore.push")
data class PushProperties(
    /** Off by default: no device is contacted until an operator turns delivery on. */
    val enabled: Boolean = false,
    val expoUrl: String = "https://exp.host/--/api/v2/push/send",
    /** Optional Expo access token ("enhanced push security"): when set, Expo refuses sends without it. */
    val expoAccessToken: String = "",
    val connectTimeoutMillis: Long = 5_000,
    val requestTimeoutMillis: Long = 15_000,
    val maxDevicesPerUser: Int = 10,
)

enum class PushPlatform { IOS, ANDROID }

/**
 * What a notification says. Texts are fixed and generic on purpose: they travel through Expo, Google (FCM) and Apple
 * (APNs), so they carry no amount, name, description or other business or personal data (ADR-0023). The app reads the
 * details from the API once the person opens it.
 */
enum class PushTemplate(val title: String, val body: String) {
    EXPENSE_SUBMITTED("Dépense à approuver", "Une dépense attend votre décision."),
    EXPENSE_APPROVED("Dépense approuvée", "Votre dépense a été approuvée."),
    EXPENSE_REJECTED("Dépense refusée", "Votre dépense a été refusée. Ouvrez-la pour voir le motif."),
}

/** One message for one device, in the Expo push format. */
data class PushMessage(val to: String, val title: String, val body: String, val data: Map<String, String>)

/** Expo's answer for one message: `ok`, or `error` with a reason such as `DeviceNotRegistered`. */
data class PushTicket(val ok: Boolean, val error: String? = null)

/** Delivery port. Expo is the only production adapter; tests record instead of sending. */
interface PushSender {
    /** Tickets in the order of [messages]. Throws on transport failure (the outbox retries). */
    fun send(messages: List<PushMessage>): List<PushTicket>
}

/** Used when delivery is off: nothing leaves the platform. */
@Component
@ConditionalOnProperty(prefix = "fincore.push", name = ["enabled"], havingValue = "false", matchIfMissing = true)
class DisabledPushSender : PushSender {
    override fun send(messages: List<PushMessage>) = messages.map { PushTicket(ok = false, error = "PushDisabled") }
}

@Component
@ConditionalOnProperty(prefix = "fincore.push", name = ["enabled"], havingValue = "true")
class ExpoPushSender(private val props: PushProperties) : PushSender {
    private val http = HttpClient.newBuilder()
        .connectTimeout(Duration.ofMillis(props.connectTimeoutMillis))
        .followRedirects(HttpClient.Redirect.NEVER)
        .build()

    override fun send(messages: List<PushMessage>): List<PushTicket> = messages.chunked(MAX_PER_REQUEST).flatMap(::sendChunk)

    private fun sendChunk(chunk: List<PushMessage>): List<PushTicket> {
        val body = chunk.map {
            mapOf("to" to it.to, "title" to it.title, "body" to it.body, "data" to it.data, "sound" to "default", "priority" to "high", "channelId" to "default")
        }
        val request = HttpRequest.newBuilder(URI.create(props.expoUrl))
            .timeout(Duration.ofMillis(props.requestTimeoutMillis))
            .header("Content-Type", "application/json")
            .header("Accept", "application/json")
            .apply { if (props.expoAccessToken.isNotBlank()) header("Authorization", "Bearer ${props.expoAccessToken}") }
            .POST(HttpRequest.BodyPublishers.ofString(Json.write(body)))
            .build()
        val response = http.send(request, HttpResponse.BodyHandlers.ofString())
        val status = response.statusCode()
        // Rate limiting and server errors are transient: the outbox retries with backoff. Other refusals will not
        // change on retry (malformed request, bad access token).
        if (status == 429 || status >= 500) throw IllegalStateException("Expo push service answered $status")
        if (status !in 200..299) throw NonRetryableEventException("Expo push service refused the request ($status)")
        return parseTickets(response.body(), chunk.size)
    }

    companion object {
        const val MAX_PER_REQUEST = 100

        internal fun parseTickets(json: String, expected: Int): List<PushTicket> {
            val root = Json.mapper.readTree(json)
            val data = root.get("data") ?: throw IllegalStateException("Expo push response without data")
            check(data.isArray && data.size() == expected) { "Expo push response has ${data.size()} tickets for $expected messages" }
            return (0 until data.size()).map { i ->
                val t = data.get(i)
                if (t.get("status")?.asString() == "ok") PushTicket(true)
                else PushTicket(false, t.get("details")?.get("error")?.asString() ?: "Unknown")
            }
        }
    }
}

/** Queues notifications through the outbox, so they exist if and only if the business change commits. */
@Component
class PushOutbox(private val outbox: OutboxPublisher) {
    fun enqueue(template: PushTemplate, organizationId: UUID, userIds: Collection<UUID>, data: Map<String, String>) {
        if (userIds.isEmpty()) return
        outbox.publish(EVENT_TYPE, "push", template.name, organizationId,
            mapOf("template" to template.name, "userIds" to userIds.map(UUID::toString).distinct(), "data" to data))
    }

    companion object {
        const val EVENT_TYPE = "notification.push.requested"
    }
}

/**
 * Sends a queued notification to every device of the recipients whose registering session is still valid. Devices
 * that Expo reports as no longer registered are forgotten. Delivery is best effort per device: one bad token never
 * blocks the others, and an at-least-once retry can at worst repeat a generic message.
 */
@Component
class PushDeliveryHandler(
    private val jdbc: JdbcClient,
    private val sender: PushSender,
    private val meters: MeterRegistry,
) : OutboxHandler {
    private val log = LoggerFactory.getLogger(javaClass)
    override val eventType = PushOutbox.EVENT_TYPE

    private data class Payload(val template: PushTemplate, val userIds: List<UUID>, val data: Map<String, String>)

    override fun handle(event: OutboxEvent) {
        val p: Payload = Json.mapper.readValue(event.payload)
        val tokens = jdbc.sql(
            """
            SELECT d.token FROM push_device d
            JOIN user_session s ON s.id = d.session_id
            JOIN app_user u ON u.id = d.user_id
            WHERE d.user_id IN (:users) AND s.revoked_at IS NULL AND s.expires_at > now() AND u.status = 'ACTIVE'
            ORDER BY d.id
            """.trimIndent(),
        ).param("users", p.userIds).query(String::class.java).list().filterNotNull()
        if (tokens.isEmpty()) return
        val messages = tokens.map { PushMessage(it, p.template.title, p.template.body, p.data + ("kind" to p.template.name)) }
        val tickets = sender.send(messages)
        var sent = 0
        tickets.forEachIndexed { i, t ->
            if (t.ok) sent++
            else if (t.error == "DeviceNotRegistered") {
                jdbc.sql("DELETE FROM push_device WHERE token = :t").param("t", messages[i].to).update()
            }
        }
        meters.counter("fincore.push.sent", "template", p.template.name).increment(sent.toDouble())
        val failed = tickets.size - sent
        if (failed > 0) {
            meters.counter("fincore.push.failed", "template", p.template.name).increment(failed.toDouble())
            log.info("Push {}: {} delivered to Expo, {} not ({})", p.template, sent, failed, tickets.mapNotNull { it.error }.distinct())
        }
    }
}

data class PushDeviceView(val platform: PushPlatform, val registeredAt: java.time.Instant)

/** Registration of the devices of the person behind a session (never an API key). */
@Service
class PushDeviceService(private val jdbc: JdbcClient, private val audit: AuditService, private val props: PushProperties) {

    @Transactional
    fun register(userId: UUID, sessionId: UUID, token: String, platform: PushPlatform): PushDeviceView {
        val clean = token.trim()
        if (!TOKEN.matches(clean)) throw ValidationException("token must be an Expo push token", code = "INVALID_PUSH_TOKEN")
        // A token identifies an installation: whoever signs in on it last receives its notifications.
        jdbc.sql(
            """
            INSERT INTO push_device (id, user_id, session_id, token, platform) VALUES (:id, :u, :s, :t, :p)
            ON CONFLICT (token) DO UPDATE SET user_id = :u, session_id = :s, platform = :p, last_registered_at = now()
            """.trimIndent(),
        ).param("id", UUID.randomUUID()).param("u", userId).param("s", sessionId).param("t", clean).param("p", platform.name).update()
        // Keep the most recently registered devices only.
        jdbc.sql(
            """
            DELETE FROM push_device WHERE user_id = :u AND id NOT IN (
                SELECT id FROM push_device WHERE user_id = :u ORDER BY last_registered_at DESC, id LIMIT :max)
            """.trimIndent(),
        ).param("u", userId).param("max", props.maxDevicesPerUser).update()
        audit.record(AuditEntry("push.device.registered", actorUserId = userId, objectType = "user", objectId = userId.toString(),
            metadata = mapOf("platform" to platform.name)))
        return PushDeviceView(platform, java.time.Instant.now())
    }

    /** Idempotent: unknown tokens, or tokens of someone else, change nothing. */
    @Transactional
    fun unregister(userId: UUID, token: String) {
        val n = jdbc.sql("DELETE FROM push_device WHERE token = :t AND user_id = :u").param("t", token.trim()).param("u", userId).update()
        if (n > 0) audit.record(AuditEntry("push.device.unregistered", actorUserId = userId, objectType = "user", objectId = userId.toString()))
    }

    companion object {
        /** `ExponentPushToken[...]` or `ExpoPushToken[...]`. */
        val TOKEN = Regex("^Expo(nent)?PushToken\\[[A-Za-z0-9_-]{8,160}]$")
    }
}
