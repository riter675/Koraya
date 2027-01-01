package com.fincore.productintel

import com.fincore.audit.application.AuditEntry
import com.fincore.audit.application.AuditService
import com.fincore.shared.events.ProductEvent
import com.fincore.shared.events.ProductEvents
import com.fincore.shared.features.FeatureFlags
import com.fincore.shared.infrastructure.Json
import com.fincore.shared.outbox.OutboxEvent
import com.fincore.shared.outbox.OutboxHandler
import com.fincore.shared.outbox.OutboxPublisher
import com.fincore.shared.security.CurrentPrincipal
import com.fincore.shared.security.CurrentUser
import io.micrometer.core.instrument.MeterRegistry
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.tags.Tag
import jakarta.validation.Valid
import jakarta.validation.constraints.NotNull
import org.slf4j.LoggerFactory
import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Component
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import tools.jackson.module.kotlin.readValue
import java.sql.Timestamp
import java.time.Clock
import java.time.Instant
import java.util.Base64
import java.util.UUID
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/**
 * Off by default: turning it on is a legal decision first (published notice), a technical one second (ADR-0026).
 * [pseudonymKey]: 32 random bytes in base64, used for nothing else. Losing it makes erasure by person impossible.
 */
@ConfigurationProperties(prefix = "fincore.product-analytics")
data class ProductAnalyticsProperties(val enabled: Boolean = false, val pseudonymKey: String = "") {
    internal val keyBytes: ByteArray? = pseudonymKey.takeIf { it.isNotBlank() }?.let { k ->
        runCatching { Base64.getDecoder().decode(k) }.getOrNull()?.takeIf { it.size >= 32 }
            ?: throw IllegalArgumentException("fincore.product-analytics.pseudonym-key must be at least 32 bytes in base64")
    }

    init {
        require(!enabled || keyBytes != null) { "fincore.product-analytics.pseudonym-key is required when product analytics is enabled" }
    }

    /** Generated toString would print the key. */
    override fun toString() = "ProductAnalyticsProperties(enabled=$enabled)"
}

/** Keyed hashes: without the key, an event cannot be tied back to a person or a space. */
@Component
class Pseudonyms(private val props: ProductAnalyticsProperties) {
    val available: Boolean get() = props.keyBytes != null
    fun subject(userId: UUID) = hmac("user:$userId")
    fun space(spaceId: UUID) = hmac("space:$spaceId")

    private fun hmac(value: String): String {
        val mac = Mac.getInstance("HmacSHA256").apply { init(SecretKeySpec(checkNotNull(props.keyBytes), "HmacSHA256")) }
        return mac.doFinal(value.toByteArray()).joinToString("") { "%02x".format(it) }
    }
}

@Component
class ConsentedProductEvents(
    private val jdbc: JdbcClient,
    private val outbox: OutboxPublisher,
    private val props: ProductAnalyticsProperties,
    private val meters: MeterRegistry,
    private val clock: Clock,
) : ProductEvents {
    private val log = LoggerFactory.getLogger(javaClass)

    override fun record(event: ProductEvent, spaceId: UUID, actorId: UUID, properties: Map<String, String>) {
        if (!props.enabled) return
        // A machine client is not a person using the product.
        if (CurrentPrincipal.apiKeyId() != null) return
        // A mistake in a measurement must not refuse a payment record or an import: drop it, count it, say so.
        event.problemWith(properties)?.let { problem ->
            log.error("Usage event {} dropped: {}", event.wireName, problem)
            meters.counter("fincore.product_events.dropped", "event", event.wireName).increment()
            return
        }
        if (!hasConsent(jdbc, actorId)) return
        // No organization on the outbox row: the payload holds the ids until the worker replaces them, then is erased.
        outbox.publish(ProductEventHandler.EVENT_TYPE, "product_event", event.wireName, null, mapOf(
            "name" to event.wireName, "occurredAt" to clock.instant().toString(), "userId" to actorId.toString(),
            "spaceId" to spaceId.toString(), "properties" to properties,
        ))
    }

    companion object {
        fun hasConsent(jdbc: JdbcClient, userId: UUID): Boolean =
            jdbc.sql("SELECT granted FROM usage_consent WHERE user_id = :u").param("u", userId).query(Boolean::class.java).optional().orElse(false)
    }
}

/** Replaces identifiers with pseudonyms and stores the event. At-least-once delivery: the event id makes it idempotent. */
@Component
class ProductEventHandler(
    private val jdbc: JdbcClient,
    private val pseudonyms: Pseudonyms,
    private val flags: FeatureFlags,
    private val props: ProductAnalyticsProperties,
) : OutboxHandler {
    override val eventType = EVENT_TYPE
    override val scrubPayloadOnSuccess = true

    private data class Payload(val name: String, val occurredAt: Instant, val userId: UUID, val spaceId: UUID, val properties: Map<String, String>)

    @Transactional
    override fun handle(event: OutboxEvent) {
        val p: Payload = Json.mapper.readValue(event.payload)
        if (!props.enabled) return
        // Locked: a withdrawal running now either waits and deletes this event, or has committed and stops it here.
        val consent = jdbc.sql("SELECT granted FROM usage_consent WHERE user_id = :u FOR SHARE").param("u", p.userId)
            .query(Boolean::class.java).optional().orElse(false)
        if (!consent) return
        val kind = jdbc.sql("SELECT kind FROM organization WHERE id = :s").param("s", p.spaceId).query(String::class.java).optional().orElse(null) ?: return
        jdbc.sql(
            """
            INSERT INTO product_event (event_id, occurred_at, name, subject_key, space_key, space_kind, properties, experiments)
            VALUES (:id, :at, :name, :subject, :space, :kind, CAST(:props AS jsonb), CAST(:exp AS jsonb))
            ON CONFLICT (event_id) DO NOTHING
            """.trimIndent(),
        ).param("id", event.eventId).param("at", Timestamp.from(p.occurredAt)).param("name", p.name)
            .param("subject", pseudonyms.subject(p.userId)).param("space", pseudonyms.space(p.spaceId)).param("kind", kind)
            .param("props", Json.write(p.properties)).param("exp", Json.write(flags.experiments(p.spaceId))).update()
    }

    companion object {
        const val EVENT_TYPE = "product.event.recorded"
    }
}

/** [granted] is null while the person has not chosen. [available] is false when KORAYA measures nothing at all. */
data class UsageMeasurementView(val available: Boolean, val granted: Boolean?, val decidedAt: Instant?)

@Service
class UsageConsentService(
    private val jdbc: JdbcClient,
    private val audit: AuditService,
    private val events: ProductEvents,
    private val pseudonyms: Pseudonyms,
    private val props: ProductAnalyticsProperties,
) {
    @Transactional(readOnly = true)
    fun get(userId: UUID): UsageMeasurementView = load(userId)

    /** Withdrawing also erases what was recorded: refusing later is worth as much as refusing first. */
    @Transactional
    fun choose(userId: UUID, granted: Boolean): UsageMeasurementView {
        val before = jdbc.sql("SELECT granted FROM usage_consent WHERE user_id = :u FOR UPDATE").param("u", userId)
            .query(Boolean::class.java).optional().orElse(null)
        if (before == granted) return load(userId)
        jdbc.sql(
            """
            INSERT INTO usage_consent (user_id, granted) VALUES (:u, :g)
            ON CONFLICT (user_id) DO UPDATE SET granted = :g, decided_at = now()
            """.trimIndent(),
        ).param("u", userId).param("g", granted).update()
        audit.record(AuditEntry(if (granted) "usage_measurement.granted" else "usage_measurement.refused", actorUserId = userId,
            objectType = "user", objectId = userId.toString()))
        if (granted) spacesOf(userId).forEach { events.record(ProductEvent.MEASUREMENT_STARTED, it, userId) } else eraseEvents(userId)
        return load(userId)
    }

    /** Called when the account closes, in its transaction. */
    @Transactional
    fun erase(userId: UUID) {
        jdbc.sql("DELETE FROM usage_consent WHERE user_id = :u").param("u", userId).update()
        eraseEvents(userId)
    }

    fun eventsOf(userId: UUID): List<Map<String, Any?>> = if (!pseudonyms.available) emptyList() else
        jdbc.sql("SELECT occurred_at, name, space_kind, properties::text FROM product_event WHERE subject_key = :s ORDER BY occurred_at")
            .param("s", pseudonyms.subject(userId)).query { rs, _ ->
                mapOf("occurredAt" to rs.getTimestamp(1).toInstant(), "name" to rs.getString(2), "spaceKind" to rs.getString(3),
                    "properties" to Json.mapper.readValue<Map<String, Any?>>(rs.getString(4)))
            }.list()

    private fun eraseEvents(userId: UUID) {
        if (pseudonyms.available) jdbc.sql("DELETE FROM product_event WHERE subject_key = :s").param("s", pseudonyms.subject(userId)).update()
    }

    private fun spacesOf(userId: UUID): List<UUID> = jdbc.sql("SELECT organization_id FROM organization_member WHERE user_id = :u AND status = 'ACTIVE'")
        .param("u", userId).query(UUID::class.java).list().filterNotNull()

    private fun load(userId: UUID): UsageMeasurementView =
        jdbc.sql("SELECT granted, decided_at FROM usage_consent WHERE user_id = :u").param("u", userId)
            .query { rs, _ -> UsageMeasurementView(props.enabled, rs.getBoolean(1), rs.getTimestamp(2).toInstant()) }
            .optional().orElse(UsageMeasurementView(props.enabled, null, null))
}

/** Nullable so a body without the field is refused instead of being read as a choice. */
data class UsageMeasurementRequest(@field:NotNull val granted: Boolean? = null)

@RestController
@RequestMapping("/api/v1/me/usage-measurement")
@Tag(name = "Privacy")
class UsageMeasurementController(private val consent: UsageConsentService) {
    @GetMapping
    @Operation(summary = "The caller's choice about usage measurement; granted is absent while they have not chosen")
    fun usageMeasurement(): UsageMeasurementView = consent.get(CurrentUser.get().userId)

    @PutMapping
    @Operation(summary = "Accept or refuse usage measurement. Refusing also erases the events already recorded.")
    fun chooseUsageMeasurement(@Valid @RequestBody body: UsageMeasurementRequest): UsageMeasurementView = consent.choose(CurrentUser.get().userId, body.granted!!)
}
