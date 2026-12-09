package com.fincore.notifications

import com.fincore.shared.infrastructure.Json
import com.fincore.shared.outbox.OutboxEvent
import com.fincore.shared.outbox.OutboxHandler
import com.fincore.shared.outbox.OutboxPublisher
import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.mail.SimpleMailMessage
import org.springframework.mail.javamail.JavaMailSender
import org.springframework.stereotype.Component
import tools.jackson.module.kotlin.readValue
import java.util.UUID

data class EmailMessage(val to: String, val subject: String, val body: String)

/** Delivery port. The SMTP adapter is the only production implementation. */
interface EmailSender {
    fun send(message: EmailMessage)
}

@ConfigurationProperties(prefix = "fincore.notifications")
data class NotificationProperties(
    val from: String = "no-reply@fincore.local",
    /** Base URL of the client application used to build links in emails. */
    val appBaseUrl: String = "http://localhost:3000",
)

@Component
class SmtpEmailSender(private val mail: JavaMailSender, private val props: NotificationProperties) : EmailSender {
    override fun send(message: EmailMessage) {
        mail.send(SimpleMailMessage().apply {
            from = props.from
            setTo(message.to)
            subject = message.subject
            text = message.body
        })
    }
}

enum class EmailTemplate { VERIFY_EMAIL, ACCOUNT_EXISTS, PASSWORD_RESET, PASSWORD_CHANGED, INVITATION, MFA_CHANGED, ACCOUNT_CLOSED }

/** Emails are queued through the outbox so they are sent if and only if the business transaction commits. */
@Component
class EmailOutbox(private val outbox: OutboxPublisher) {
    fun enqueue(to: String, template: EmailTemplate, params: Map<String, String> = emptyMap(), organizationId: UUID? = null) {
        outbox.publish(EVENT_TYPE, "email", template.name, organizationId, mapOf("to" to to, "template" to template.name, "params" to params))
    }

    companion object {
        const val EVENT_TYPE = "notification.email.requested"
    }
}

@Component
class EmailDeliveryHandler(private val sender: EmailSender, private val props: NotificationProperties) : OutboxHandler {
    override val eventType = EmailOutbox.EVENT_TYPE
    override val scrubPayloadOnSuccess = true

    private data class Payload(val to: String, val template: EmailTemplate, val params: Map<String, String>)

    override fun handle(event: OutboxEvent) {
        val p: Payload = Json.mapper.readValue(event.payload)
        sender.send(render(p))
    }

    private fun render(p: Payload): EmailMessage {
        val base = props.appBaseUrl
        val prm = p.params
        return when (p.template) {
            EmailTemplate.VERIFY_EMAIL -> EmailMessage(p.to, "Confirm your email address",
                "Confirm your email address by opening: $base/verify-email?token=${prm["token"]}\nThis link expires in 24 hours.")
            EmailTemplate.ACCOUNT_EXISTS -> EmailMessage(p.to, "Sign-up attempt on your account",
                "Someone tried to create an account with this email address. If it was you, sign in or reset your password at $base/login.")
            EmailTemplate.PASSWORD_RESET -> EmailMessage(p.to, "Reset your password",
                "Reset your password by opening: $base/reset-password?token=${prm["token"]}\nThis link expires in 30 minutes. If you did not request it, ignore this email.")
            EmailTemplate.PASSWORD_CHANGED -> EmailMessage(p.to, "Your password was changed",
                "Your password was changed and your sessions were signed out. If this was not you, contact your administrator immediately.")
            EmailTemplate.INVITATION -> EmailMessage(p.to, "Invitation to join ${prm["organization"]}",
                "You were invited to join ${prm["organization"]}. Accept the invitation: $base/invitations/accept?token=${prm["token"]}\nThis invitation expires in 7 days.")
            EmailTemplate.MFA_CHANGED -> EmailMessage(p.to, "Two-factor authentication changed",
                "Two-factor authentication was ${prm["change"]} on your account. If this was not you, contact your administrator immediately.")
            EmailTemplate.ACCOUNT_CLOSED -> EmailMessage(p.to, "Your account was closed",
                "Your account was closed and your personal data removed from it. Records you created inside organizations remain with those organizations. If this was not you, contact support immediately.")
        }
    }
}
