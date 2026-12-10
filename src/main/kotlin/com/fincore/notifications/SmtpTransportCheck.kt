package com.fincore.notifications

import org.springframework.beans.factory.SmartInitializingSingleton
import org.springframework.core.env.Environment
import org.springframework.stereotype.Component

/**
 * Startup guard: SMTP credentials are never sent over a clear-text connection. When a relay login is configured,
 * the connection must either start with TLS (SMTPS) or require STARTTLS; otherwise the application stops instead of
 * leaking the relay password (and every e-mail) on the network. The local Mailpit sink has no login and is unaffected.
 */
@Component
class SmtpTransportCheck(private val env: Environment) : SmartInitializingSingleton {
    override fun afterSingletonsInstantiated() {
        problem(
            username = env.getProperty("spring.mail.username"),
            props = { env.getProperty("spring.mail.properties.$it") },
        )?.let { throw IllegalStateException(it) }
    }

    companion object {
        fun problem(username: String?, props: (String) -> String?): String? {
            if (username.isNullOrBlank()) return null
            val implicitTls = props("mail.smtp.ssl.enable").toBoolean()
            val requiredStartTls = props("mail.smtp.starttls.required").toBoolean()
            val auth = props("mail.smtp.auth").toBoolean()
            return when {
                !implicitTls && !requiredStartTls -> "SMTP login configured without TLS: set SMTP_STARTTLS=true"
                !auth -> "SMTP login configured but authentication is off: set SMTP_AUTH=true"
                else -> null
            }
        }
    }
}
