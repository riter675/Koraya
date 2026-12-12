package com.fincore.notifications

import com.fincore.shared.infrastructure.Json
import com.fincore.shared.outbox.OutboxEvent
import jakarta.mail.Session
import jakarta.mail.internet.InternetAddress
import jakarta.mail.internet.MimeMessage
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.mail.javamail.JavaMailSenderImpl
import java.io.ByteArrayOutputStream
import java.util.Properties
import java.util.UUID

class EmailTemplatesTest {
    private val props = NotificationProperties(from = "no-reply@koraya.test", appBaseUrl = "https://app.koraya.test")

    private fun render(template: EmailTemplate, params: Map<String, String> = emptyMap()): EmailMessage {
        val sent = mutableListOf<EmailMessage>()
        val handler = EmailDeliveryHandler(object : EmailSender { override fun send(message: EmailMessage) { sent += message } }, props)
        val payload = Json.write(mapOf("to" to "a@b.test", "template" to template.name, "params" to params))
        handler.handle(OutboxEvent(1, UUID.randomUUID(), EmailOutbox.EVENT_TYPE, "email", template.name, null, payload, 0))
        return sent.single()
    }

    @Test
    fun `every template is French, branded, signed and free of unfilled values`() {
        val params = mapOf(
            "token" to "tok_123", "organization" to "Atelier Démo", "change" to "enabled",
            "reference" to "SUP-ABC234", "category" to "Question", "subject" to "Export", "message" to "Comment exporter ?",
            "author" to "Awa Diallo", "email" to "awa@example.test", "page" to "/app",
        )
        for (t in EmailTemplate.entries) {
            val m = render(t, params)
            assertThat(m.subject).describedAs(t.name).startsWith("KORAYA · ")
            assertThat(m.body).describedAs(t.name)
                .doesNotContain("null").doesNotContain("\${").doesNotStartWith(" ")
                .endsWith("Ce message est envoyé automatiquement : merci de ne pas y répondre.")
            assertThat(m.body.lines()).describedAs(t.name).allSatisfy { assertThat(it).doesNotStartWith("    ") }
        }
    }

    @Test
    fun `links keep their path and token so the web pages and the tests can read them`() {
        assertThat(render(EmailTemplate.VERIFY_EMAIL, mapOf("token" to "abc")).body).contains("https://app.koraya.test/verify-email?token=abc")
        assertThat(render(EmailTemplate.PASSWORD_RESET, mapOf("token" to "def")).body).contains("https://app.koraya.test/reset-password?token=def")
        val invite = render(EmailTemplate.INVITATION, mapOf("token" to "ghi", "organization" to "Atelier Démo"))
        assertThat(invite.subject).isEqualTo("KORAYA · Invitation à rejoindre Atelier Démo")
        assertThat(invite.body).contains("https://app.koraya.test/invitations/accept?token=ghi")
    }

    @Test
    fun `the two-factor change is described in French`() {
        assertThat(render(EmailTemplate.MFA_CHANGED, mapOf("change" to "enabled")).subject).isEqualTo("KORAYA · Double authentification activée")
        assertThat(render(EmailTemplate.MFA_CHANGED, mapOf("change" to "disabled")).subject).isEqualTo("KORAYA · Double authentification désactivée")
    }

    @Test
    fun `the SMTP message carries the sender name and UTF-8 text`() {
        val captured = mutableListOf<MimeMessage>()
        val mail = object : JavaMailSenderImpl() {
            override fun doSend(mimeMessages: Array<out MimeMessage>, originalMessages: Array<out Any>?) { captured += mimeMessages }
        }
        mail.session = Session.getInstance(Properties())
        SmtpEmailSender(mail, props).send(EmailMessage("a@b.test", "KORAYA · Votre compte a été fermé", "Données retirées."))

        val m = captured.single()
        assertThat((m.from.single() as InternetAddress).personal).isEqualTo("KORAYA")
        assertThat((m.from.single() as InternetAddress).address).isEqualTo("no-reply@koraya.test")
        assertThat(m.subject).isEqualTo("KORAYA · Votre compte a été fermé")
        assertThat(m.content as String).isEqualTo("Données retirées.")
        val raw = ByteArrayOutputStream().also { m.writeTo(it) }.toString(Charsets.US_ASCII)
        assertThat(raw).containsIgnoringCase("charset=UTF-8")
    }
}
