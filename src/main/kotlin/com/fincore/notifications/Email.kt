package com.fincore.notifications

import com.fincore.shared.infrastructure.Json
import com.fincore.shared.outbox.OutboxEvent
import com.fincore.shared.outbox.OutboxHandler
import com.fincore.shared.outbox.OutboxPublisher
import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.mail.javamail.JavaMailSender
import org.springframework.mail.javamail.MimeMessageHelper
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
    /** Display name shown with the sender address. */
    val fromName: String = "KORAYA",
    /** Base URL of the client application used to build links in emails. */
    val appBaseUrl: String = "http://localhost:3000",
    /** Where help centre requests are forwarded. Blank: the sender address itself. */
    val supportInbox: String = "",
)

@Component
class SmtpEmailSender(private val mail: JavaMailSender, private val props: NotificationProperties) : EmailSender {
    override fun send(message: EmailMessage) {
        // Explicit UTF-8: the texts are French (accents in subject and body).
        mail.send { mime ->
            MimeMessageHelper(mime, false, "UTF-8").apply {
                setFrom(props.from, props.fromName)
                setTo(message.to)
                setSubject(message.subject)
                setText(message.body, false)
            }
        }
    }
}

enum class EmailTemplate { VERIFY_EMAIL, ACCOUNT_EXISTS, PASSWORD_RESET, PASSWORD_CHANGED, INVITATION, MFA_CHANGED, ACCOUNT_CLOSED, SUPPORT_ACK, SUPPORT_FORWARD, REMINDER }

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
        val (subject, text) = when (p.template) {
            EmailTemplate.VERIFY_EMAIL -> "Confirmez votre adresse e-mail" to """
                Bienvenue sur KORAYA.

                Pour activer votre compte, confirmez votre adresse e-mail en ouvrant ce lien :
                $base/verify-email?token=${prm["token"]}

                Ce lien expire dans 24 heures. Si vous n'avez pas créé de compte, ignorez ce message.
                """
            EmailTemplate.ACCOUNT_EXISTS -> "Tentative d'inscription avec votre adresse" to """
                Quelqu'un a essayé de créer un compte KORAYA avec votre adresse e-mail, qui est déjà utilisée.

                Si c'était vous, connectez-vous ou réinitialisez votre mot de passe :
                $base/login

                Sinon, vous n'avez rien à faire : votre compte n'a pas été modifié.
                """
            EmailTemplate.PASSWORD_RESET -> "Réinitialisation de votre mot de passe" to """
                Vous avez demandé à réinitialiser votre mot de passe KORAYA. Choisissez-en un nouveau ici :
                $base/reset-password?token=${prm["token"]}

                Ce lien expire dans 30 minutes. Si vous n'êtes pas à l'origine de cette demande, ignorez ce message :
                votre mot de passe actuel reste valable.
                """
            EmailTemplate.PASSWORD_CHANGED -> "Votre mot de passe a été modifié" to """
                Le mot de passe de votre compte KORAYA vient d'être modifié, et vos autres sessions ont été fermées.

                Si vous n'êtes pas à l'origine de ce changement, réinitialisez votre mot de passe sans attendre
                ($base/forgot-password) et prévenez l'administrateur de votre organisation.
                """
            EmailTemplate.INVITATION -> "Invitation à rejoindre ${prm["organization"]}" to """
                Vous êtes invité(e) à rejoindre l'organisation ${prm["organization"]} sur KORAYA.

                Pour accepter l'invitation :
                $base/invitations/accept?token=${prm["token"]}

                Cette invitation expire dans 7 jours. Si vous ne connaissez pas cette organisation, ignorez ce message.
                """
            EmailTemplate.MFA_CHANGED -> {
                val change = if (prm["change"] == "enabled") "activée" else "désactivée"
                "Double authentification $change" to """
                La double authentification a été $change sur votre compte KORAYA.

                Si vous n'êtes pas à l'origine de ce changement, changez votre mot de passe sans attendre
                ($base/forgot-password) et prévenez l'administrateur de votre organisation.
                """
            }
            EmailTemplate.ACCOUNT_CLOSED -> "Votre compte a été fermé" to """
                Votre compte KORAYA a été fermé et vos données personnelles en ont été retirées. Les écritures que vous
                avez créées dans des organisations restent la propriété de ces organisations.

                Si vous n'êtes pas à l'origine de cette fermeture, contactez le support sans attendre.
                """
            EmailTemplate.SUPPORT_ACK -> "Demande ${prm["reference"]} bien reçue" to """
                Nous avons bien reçu votre demande et nous y répondrons par e-mail.

                Référence : ${prm["reference"]}
                Type : ${prm["category"]}
                Objet : ${prm["subject"]}

                Gardez cette référence : elle permet de retrouver votre demande. Vous pouvez suivre vos demandes
                dans l'espace Aide ($base/app/help).
                """
            // Generic on purpose: no amount, name or organization. The screen shows the details after sign-in.
            EmailTemplate.REMINDER -> {
                val (title, line) = when (prm["kind"]) {
                    "APPROVALS_WAITING" -> "Des dépenses attendent votre décision" to "Une ou plusieurs dépenses attendent votre décision dans KORAYA."
                    "MONTH_REVIEW_DUE" -> "Revue du mois à faire" to "Le mois dernier est terminé : sa revue vous attend dans KORAYA."
                    else -> "Votre bilan du mois est prêt" to "Le bilan du mois dernier est prêt dans votre espace KORAYA."
                }
                title to """
                $line

                Ouvrir KORAYA : $base/app

                Vous recevez ce rappel parce que vous l'avez demandé. Pour l'arrêter :
                $base/app/rappels
                """
            }
            // Internal: to the support inbox. The person's text is quoted as-is, in a plain-text email.
            EmailTemplate.SUPPORT_FORWARD -> "${prm["category"]} ${prm["reference"]} : ${prm["subject"]}" to (
                "Nouvelle demande depuis l'espace Aide.\n\n" +
                    "Référence : ${prm["reference"]}\nType : ${prm["category"]}\n" +
                    "Auteur : ${prm["author"]} <${prm["email"]}>\nOrganisation : ${prm["organization"]}\nPage : ${prm["page"]}\n\n" +
                    "Objet : ${prm["subject"]}\n\n${prm["message"]}\n\n" +
                    "Répondez directement à ${prm["email"]} en rappelant la référence."
                )
        }
        // The forwarded request is free text: trimIndent would reflow the person's own indentation.
        val body = if (p.template == EmailTemplate.SUPPORT_FORWARD) text else text.trimIndent()
        return EmailMessage(p.to, "KORAYA · $subject", body + SIGNATURE)
    }

    private companion object {
        const val SIGNATURE = "\n\n-- \nKORAYA\nCe message est envoyé automatiquement : merci de ne pas y répondre."
    }
}
