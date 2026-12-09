package com.fincore.support

import com.fincore.notifications.EmailMessage
import com.fincore.notifications.EmailSender
import com.fincore.shared.outbox.OutboxProcessor
import com.fincore.shared.security.RateLimiter
import org.junit.jupiter.api.BeforeEach
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.boot.testcontainers.service.connection.ServiceConnection
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Import
import org.springframework.context.annotation.Primary
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.test.web.servlet.MockMvc
import org.testcontainers.postgresql.PostgreSQLContainer
import tools.jackson.databind.json.JsonMapper
import java.util.concurrent.CopyOnWriteArrayList

@TestConfiguration(proxyBeanMethods = false)
class TestInfrastructure {
    @Bean
    @ServiceConnection
    fun postgres(): PostgreSQLContainer = PostgreSQLContainer("postgres:17-alpine")

    @Bean
    @Primary
    fun recordingEmailSender() = RecordingEmailSender()

    @Bean
    fun auditCoverageWebConfig(jdbc: JdbcClient) = AuditCoverageRecorder.WebConfig(jdbc)
}

/** Captures outgoing emails instead of using SMTP (tokens are read from the captured body). */
class RecordingEmailSender : EmailSender {
    val sent = CopyOnWriteArrayList<EmailMessage>()
    @Volatile var failNext = 0
    /** address -> remaining simulated failures (targeted, unaffected by other queued emails) */
    val failFor = java.util.concurrent.ConcurrentHashMap<String, Int>()

    override fun send(message: EmailMessage) {
        val remaining = failFor[message.to.lowercase()] ?: 0
        if (remaining > 0) {
            failFor[message.to.lowercase()] = remaining - 1
            throw IllegalStateException("simulated SMTP outage")
        }
        if (failNext > 0) {
            failNext--
            throw IllegalStateException("simulated SMTP outage")
        }
        sent += message
    }

    fun lastTo(email: String): EmailMessage? = sent.lastOrNull { it.to.equals(email, ignoreCase = true) }

    fun tokenFrom(email: String): String {
        val body = lastTo(email)?.body ?: error("no email for $email")
        return Regex("token=([A-Za-z0-9_-]+)").find(body)?.groupValues?.get(1) ?: error("no token in email")
    }
}

@SpringBootTest
@AutoConfigureMockMvc
@Import(TestInfrastructure::class)
abstract class IntegrationTest {
    @Autowired lateinit var mvc: MockMvc
    @Autowired lateinit var mapper: JsonMapper
    @Autowired lateinit var jdbc: JdbcClient
    @Autowired lateinit var mail: RecordingEmailSender
    @Autowired lateinit var outbox: OutboxProcessor
    @Autowired lateinit var rateLimiter: RateLimiter

    val api: Api by lazy { Api(mvc, mapper, mail, outbox) }

    @BeforeEach
    fun resetSharedState() {
        mail.sent.clear()
        mail.failNext = 0
        mail.failFor.clear()
        rateLimiter.reset()
        outbox.drain()
    }
}
