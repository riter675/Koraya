package com.fincore.notifications

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class SmtpTransportCheckTest {
    private fun check(user: String?, vararg p: Pair<String, String>) = SmtpTransportCheck.problem(user) { p.toMap()[it] }

    @Test
    fun `local sink without login is accepted`() {
        assertThat(check(null)).isNull()
        assertThat(check("")).isNull()
    }

    @Test
    fun `login without TLS is refused`() {
        assertThat(check("relay-user", "mail.smtp.auth" to "true")).contains("SMTP_STARTTLS")
        assertThat(check("relay-user", "mail.smtp.auth" to "true", "mail.smtp.starttls.enable" to "true")).contains("SMTP_STARTTLS")
    }

    @Test
    fun `login without authentication is refused`() {
        assertThat(check("relay-user", "mail.smtp.starttls.required" to "true")).contains("SMTP_AUTH")
    }

    @Test
    fun `login over required STARTTLS or implicit TLS is accepted`() {
        assertThat(check("relay-user", "mail.smtp.auth" to "true", "mail.smtp.starttls.required" to "true")).isNull()
        assertThat(check("relay-user", "mail.smtp.auth" to "true", "mail.smtp.ssl.enable" to "true")).isNull()
    }
}
