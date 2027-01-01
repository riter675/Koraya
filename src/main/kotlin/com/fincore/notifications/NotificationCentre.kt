package com.fincore.notifications

import com.fincore.audit.application.AuditEntry
import com.fincore.audit.application.AuditService
import com.fincore.shared.domain.NotFoundException
import com.fincore.shared.events.ProductEvent
import com.fincore.shared.events.ProductEvents
import com.fincore.shared.infrastructure.PersonalFeature
import com.fincore.shared.security.CurrentUser
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.tags.Tag
import jakarta.validation.Valid
import jakarta.validation.constraints.NotNull
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.time.Clock
import java.time.Duration
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/**
 * Reminders a person can receive. In the application, only what someone else is waiting for is on by default; every
 * email is off until asked for.
 */
enum class NotificationKind(val inAppByDefault: Boolean) { APPROVALS_WAITING(true), MONTH_REVIEW_DUE(false), MONTHLY_SUMMARY(false) }

data class NotificationPreference(val kind: NotificationKind, val inApp: Boolean, val email: Boolean)
data class NotificationView(val id: UUID, val kind: NotificationKind, val organizationId: UUID, val organizationName: String?, val period: String?, val createdAt: Instant, val read: Boolean)
data class NotificationList(val unread: Long, val items: List<NotificationView>)

@Service
class NotificationCentre(
    private val jdbc: JdbcClient, private val emails: EmailOutbox, private val audit: AuditService, private val events: ProductEvents,
    private val personal: PersonalFeature, private val clock: Clock,
) {
    @Transactional(readOnly = true)
    fun preferences(userId: UUID): List<NotificationPreference> {
        val chosen = jdbc.sql("SELECT kind, in_app, email FROM notification_preference WHERE user_id = :u").param("u", userId)
            .query { rs, _ -> rs.getString(1) to (rs.getBoolean(2) to rs.getBoolean(3)) }.list().toMap()
        return NotificationKind.entries.filter { it != NotificationKind.MONTHLY_SUMMARY || personal.enabled }
            .map { k -> chosen[k.name]?.let { NotificationPreference(k, it.first, it.second) } ?: NotificationPreference(k, k.inAppByDefault, false) }
    }

    @Transactional
    fun choose(userId: UUID, kind: NotificationKind, inApp: Boolean, email: Boolean): List<NotificationPreference> {
        jdbc.sql(
            """
            INSERT INTO notification_preference (user_id, kind, in_app, email) VALUES (:u, :k, :a, :e)
            ON CONFLICT (user_id, kind) DO UPDATE SET in_app = :a, email = :e, updated_at = now()
            """.trimIndent(),
        ).param("u", userId).param("k", kind.name).param("a", inApp).param("e", email).update()
        audit.record(AuditEntry("notification.preference.updated", actorUserId = userId, objectType = "user", objectId = userId.toString(),
            metadata = mapOf("kind" to kind.name, "inApp" to inApp, "email" to email)))
        return preferences(userId)
    }

    /** Only for spaces the person still belongs to; nothing about a personal space while KORAYA Personnel is off. */
    @Transactional(readOnly = true)
    fun list(userId: UUID): NotificationList {
        val where = """FROM notification n JOIN organization o ON o.id = n.organization_id AND o.status = 'ACTIVE' AND (o.kind = 'BUSINESS' OR :personal)
                       JOIN organization_member m ON m.organization_id = n.organization_id AND m.user_id = n.user_id AND m.status = 'ACTIVE'
                       WHERE n.user_id = :u AND n.in_app"""
        val unread = jdbc.sql("SELECT count(*) $where AND n.read_at IS NULL").param("u", userId).param("personal", personal.enabled).query(Long::class.java).single()
        val items = jdbc.sql(
            """SELECT n.id, n.kind, n.organization_id, CASE o.kind WHEN 'BUSINESS' THEN coalesce(o.trade_name, o.legal_name) END, n.period, n.created_at,
                      n.read_at IS NOT NULL $where ORDER BY n.created_at DESC, n.id LIMIT 30""",
        ).param("u", userId).param("personal", personal.enabled).query { rs, _ ->
            NotificationView(rs.getObject(1, UUID::class.java), NotificationKind.valueOf(rs.getString(2)), rs.getObject(3, UUID::class.java),
                rs.getString(4), rs.getString(5), rs.getTimestamp(6).toInstant(), rs.getBoolean(7))
        }.list()
        return NotificationList(unread, items)
    }

    @Transactional
    fun markRead(userId: UUID, id: UUID) {
        val found = jdbc.sql("SELECT organization_id, kind, read_at IS NOT NULL FROM notification WHERE id = :id AND user_id = :u FOR UPDATE")
            .param("id", id).param("u", userId)
            .query { rs, _ -> Triple(rs.getObject(1, UUID::class.java), rs.getString(2), rs.getBoolean(3)) }.optional().orElseThrow { NotFoundException("Notification not found") }
        if (found.third) return
        jdbc.sql("UPDATE notification SET read_at = now() WHERE id = :id").param("id", id).update()
        events.record(ProductEvent.NOTIFICATION_READ, found.first, userId, mapOf("kind" to found.second))
    }

    /**
     * Sends one reminder to one person, within their choices. [dedupKey] makes it happen once whatever the number of
     * instances or runs. Returns false when nothing was sent. An unread reminder of the same kind is never doubled in
     * the application; emails are capped and stop by themselves when the person no longer comes back.
     */
    @Transactional
    fun remind(userId: UUID, orgId: UUID, kind: NotificationKind, dedupKey: String, period: String? = null): Boolean {
        // Serializes reminders to one person, so two kinds evaluated at once cannot both pass under the email cap.
        val email = jdbc.sql("SELECT email FROM app_user WHERE id = :u AND status = 'ACTIVE' FOR UPDATE").param("u", userId)
            .query(String::class.java).optional().orElse(null) ?: return false
        val pref = preferences(userId).firstOrNull { it.kind == kind } ?: return false
        val inApp = pref.inApp && jdbc.sql("SELECT count(*) FROM notification WHERE user_id = :u AND organization_id = :o AND kind = :k AND in_app AND read_at IS NULL")
            .param("u", userId).param("o", orgId).param("k", kind.name).query(Long::class.java).single() == 0L
        val byEmail = pref.email && mayEmail(userId)
        if (!inApp && !byEmail) return false
        val inserted = jdbc.sql(
            """
            INSERT INTO notification (id, organization_id, user_id, kind, period, dedup_key, in_app, emailed, created_at)
            VALUES (:id, :o, :u, :k, :p, :d, :a, :e, :now) ON CONFLICT (user_id, dedup_key) DO NOTHING
            """.trimIndent(),
        ).param("id", UUID.randomUUID()).param("o", orgId).param("u", userId).param("k", kind.name).param("p", period).param("d", dedupKey)
            .param("a", inApp).param("e", byEmail).param("now", Timestamp.from(clock.instant())).update()
        if (inserted == 0) return false
        if (byEmail) emails.enqueue(email, EmailTemplate.REMINDER, mapOf("kind" to kind.name))
        events.record(ProductEvent.NOTIFICATION_SENT, orgId, userId, mapOf("kind" to kind.name, "channel" to if (inApp && byEmail) "BOTH" else if (byEmail) "EMAIL" else "IN_APP"))
        return true
    }

    private fun mayEmail(userId: UUID): Boolean {
        val last = jdbc.sql("SELECT created_at FROM notification WHERE user_id = :u AND emailed ORDER BY created_at DESC LIMIT $SILENCE_AFTER").param("u", userId)
            .query(Timestamp::class.java).list().filterNotNull().map { it.toInstant() }
        val weekAgo = clock.instant().minus(Duration.ofDays(7))
        if (last.count { it.isAfter(weekAgo) } >= MAX_EMAILS_PER_WEEK) return false
        if (last.size < SILENCE_AFTER) return true
        return jdbc.sql("SELECT count(*) FROM user_session WHERE user_id = :u AND last_seen_at > :t").param("u", userId).param("t", Timestamp.from(last.last()))
            .query(Long::class.java).single() > 0
    }

    companion object {
        const val MAX_EMAILS_PER_WEEK = 2
        /** Emails sent in a row without the person ever coming back before KORAYA goes quiet. */
        const val SILENCE_AFTER = 3
    }
}

data class NotificationPreferenceRequest(@field:NotNull val inApp: Boolean? = null, @field:NotNull val email: Boolean? = null)

@RestController
@RequestMapping("/api/v1/me")
@Tag(name = "Notifications")
class NotificationController(private val centre: NotificationCentre) {
    @GetMapping("/notifications")
    @Operation(summary = "The caller's 30 latest reminders and how many are unread")
    fun notifications(): NotificationList = centre.list(CurrentUser.get().userId)

    @PostMapping("/notifications/{id}/read")
    fun readNotification(@PathVariable id: UUID): NotificationList {
        val user = CurrentUser.get().userId
        centre.markRead(user, id)
        return centre.list(user)
    }

    @GetMapping("/notification-preferences")
    fun notificationPreferences(): List<NotificationPreference> = centre.preferences(CurrentUser.get().userId)

    @PutMapping("/notification-preferences/{kind}")
    fun chooseNotificationPreference(@PathVariable kind: NotificationKind, @Valid @RequestBody body: NotificationPreferenceRequest): List<NotificationPreference> =
        centre.choose(CurrentUser.get().userId, kind, body.inApp!!, body.email!!)
}
