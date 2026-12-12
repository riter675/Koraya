package com.fincore.helpdesk

import com.fincore.audit.application.AuditEntry
import com.fincore.audit.application.AuditService
import com.fincore.notifications.EmailOutbox
import com.fincore.notifications.EmailTemplate
import com.fincore.notifications.NotificationProperties
import com.fincore.shared.domain.TooManyRequestsException
import com.fincore.shared.domain.ValidationException
import com.fincore.shared.security.CurrentUser
import com.fincore.shared.security.RateLimiter
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.tags.Tag
import jakarta.validation.Valid
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Size
import org.springframework.http.HttpStatus
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController
import java.security.SecureRandom
import java.time.Instant
import java.time.OffsetDateTime
import java.util.UUID

enum class SupportCategory(val label: String) {
    QUESTION("Question"), BUG("Problème technique"), COMPLAINT("Réclamation"), SUGGESTION("Suggestion")
}

data class SupportRequestView(
    val id: UUID,
    val reference: String,
    val category: SupportCategory,
    val subject: String,
    val status: String,
    val createdAt: Instant,
)

data class CreateSupportRequest(
    @field:NotNull val category: SupportCategory? = null,
    @field:NotBlank @field:Size(min = 3, max = 150) val subject: String? = null,
    @field:NotBlank @field:Size(min = 10, max = 5000) val message: String? = null,
    /** Organization the person was working in, if any: context for whoever answers. */
    val organizationId: UUID? = null,
    /** In-app path the request was sent from (no query string), e.g. /app/{id}/imports. */
    @field:Size(max = 300) val page: String? = null,
)

/**
 * Help centre requests (questions, bugs, complaints, suggestions) from signed-in people. Each request is stored,
 * acknowledged to its author with a reference, and forwarded to the support inbox; all mail goes through the outbox,
 * so nothing is sent unless the request is saved.
 */
@Service
class SupportService(
    private val jdbc: JdbcClient,
    private val audit: AuditService,
    private val emails: EmailOutbox,
    private val rateLimiter: RateLimiter,
    private val notifications: NotificationProperties,
) {
    @Transactional
    fun create(userId: UUID, req: CreateSupportRequest): SupportRequestView {
        rateLimiter.check("support", userId.toString())
        val recent = jdbc.sql("SELECT count(*) FROM support_request WHERE user_id = :u AND created_at > now() - interval '1 day'")
            .param("u", userId).query(Long::class.java).single()
        if (recent >= DAILY_LIMIT) throw TooManyRequestsException("Daily support request limit reached", retryAfterSeconds = 3600)

        val subject = singleLine(req.subject!!)
        val message = req.message!!.replace("\r\n", "\n").trim()
        if (subject.length < 3) throw ValidationException("subject is too short")
        if (message.length < 10) throw ValidationException("message is too short")
        val page = req.page?.trim()?.takeIf { PAGE.matches(it) }
        // Context only: kept when the person really belongs to that organization, dropped otherwise.
        val org = req.organizationId?.let { id ->
            jdbc.sql(
                """SELECT o.legal_name FROM organization o JOIN organization_member m ON m.organization_id = o.id
                   WHERE o.id = :o AND m.user_id = :u AND m.status = 'ACTIVE'""",
            ).param("o", id).param("u", userId).query(String::class.java).optional().orElse(null)?.let { id to it }
        }
        val user = jdbc.sql("SELECT email, first_name, last_name FROM app_user WHERE id = :u")
            .param("u", userId).query { rs, _ -> Triple(rs.getString(1), rs.getString(2), rs.getString(3)) }.single()

        val id = UUID.randomUUID()
        val reference = newReference()
        val createdAt = jdbc.sql(
            """INSERT INTO support_request (id, reference, user_id, context_org_id, category, subject, message, page)
               VALUES (:id, :ref, :u, :org, :cat, :subject, :message, :page) RETURNING created_at""",
        ).param("id", id).param("ref", reference).param("u", userId).param("org", org?.first)
            .param("cat", req.category!!.name).param("subject", subject).param("message", message).param("page", page)
            .query(OffsetDateTime::class.java).single()!!.toInstant()

        val category = req.category.label
        emails.enqueue(user.first, EmailTemplate.SUPPORT_ACK, mapOf("reference" to reference, "category" to category, "subject" to subject))
        val inbox = notifications.supportInbox.ifBlank { notifications.from }
        emails.enqueue(
            inbox, EmailTemplate.SUPPORT_FORWARD,
            mapOf(
                "reference" to reference, "category" to category, "subject" to subject, "message" to message,
                "author" to "${user.second} ${user.third}".trim(), "email" to user.first,
                "organization" to (org?.second ?: "aucune"), "page" to (page ?: "non précisée"),
            ),
        )
        audit.record(AuditEntry("support.request.created", actorUserId = userId, objectType = "support_request", objectId = id.toString(),
            metadata = mapOf("reference" to reference, "category" to req.category.name)))
        return SupportRequestView(id, reference, req.category, subject, "OPEN", createdAt)
    }

    @Transactional(readOnly = true)
    fun list(userId: UUID): List<SupportRequestView> = jdbc.sql(
        """SELECT id, reference, category, subject, status, created_at FROM support_request
           WHERE user_id = :u ORDER BY created_at DESC LIMIT 50""",
    ).param("u", userId).query { rs, _ ->
        SupportRequestView(
            rs.getObject("id", UUID::class.java), rs.getString("reference"), SupportCategory.valueOf(rs.getString("category")),
            rs.getString("subject"), rs.getString("status"), rs.getObject("created_at", OffsetDateTime::class.java).toInstant(),
        )
    }.list()

    private fun newReference(): String {
        val chars = CharArray(6) { ALPHABET[random.nextInt(ALPHABET.length)] }
        return "SUP-${String(chars)}"
    }

    companion object {
        const val DAILY_LIMIT = 20
        /** No look-alike characters (0/O, 1/I): the reference is read back over the phone. */
        private const val ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"
        private val random = SecureRandom()
        private val PAGE = Regex("^/[A-Za-z0-9/_-]{0,299}$")
        private val CONTROL = Regex("[\\p{Cntrl}\\u2028\\u2029]+")

        /** A subject ends up in an email subject line: no line breaks or control characters, spaces collapsed. */
        fun singleLine(s: String) = s.replace(CONTROL, " ").replace(Regex("\\s+"), " ").trim()
    }
}

@RestController
@RequestMapping("/api/v1/me/support-requests")
@Tag(name = "Support", description = "Help centre: questions, bug reports and complaints of the signed-in person.")
class SupportController(private val support: SupportService) {

    @Operation(summary = "Send a question, bug report, complaint or suggestion. The author receives an acknowledgement with a reference.")
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    fun createSupportRequest(@Valid @RequestBody body: CreateSupportRequest): SupportRequestView =
        support.create(CurrentUser.get().userId, body)

    @Operation(summary = "The signed-in person's own requests, most recent first (at most 50).")
    @GetMapping
    fun listSupportRequests(): List<SupportRequestView> = support.list(CurrentUser.get().userId)
}
