package com.fincore.support

import com.fincore.notifications.EmailMessage
import com.fincore.notifications.EmailSender
import com.fincore.shared.outbox.OutboxProcessor
import com.fincore.shared.security.RateLimiter
import org.junit.jupiter.api.BeforeEach
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Import
import org.springframework.context.annotation.Primary
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.testcontainers.postgresql.PostgreSQLContainer
import tools.jackson.databind.json.JsonMapper
import java.util.concurrent.CopyOnWriteArrayList

/**
 * One PostgreSQL container for the whole run, set up like production (ADR-0020): Flyway migrates as the owner
 * (the container's administrator), while the application pool connects as the least-privilege runtime login created
 * by the real bootstrap script. Every integration test therefore runs with the production privilege model, and
 * [DatabasePrivilegeCheck] refuses to start if that ever regresses.
 */
object TestDatabase {
    const val RUNTIME_USER = "fincore_runtime"
    /** Synthetic, generated per run. */
    val runtimePassword: String = "rt-" + java.util.UUID.randomUUID()

    val container: PostgreSQLContainer by lazy {
        PostgreSQLContainer(
            // Pinned by digest, like docker-compose.yml; same official image, so declared compatible.
            org.testcontainers.utility.DockerImageName.parse("postgres:17-alpine@sha256:cc4e2396139bef278ab10859a6c70354cdf388d845381a01ca0aadce12f104c0").asCompatibleSubstituteFor("postgres"),
        ).also { c ->
            c.start()
            val script = java.io.File("deploy/postgres/bootstrap-roles.sql").readText()
                .replace(":'runtime_user'", "'$RUNTIME_USER'")
                .replace(":'runtime_password'", "'$runtimePassword'")
                .replace(":'migration_user'", "'${c.username}'")
            java.sql.DriverManager.getConnection(c.jdbcUrl, c.username, c.password).use { conn -> conn.createStatement().use { it.execute(script) } }
        }
    }

    /** Owner-level access for test set-up that the runtime login is (rightly) not allowed to do. */
    val admin: JdbcClient by lazy {
        JdbcClient.create(org.springframework.jdbc.datasource.DriverManagerDataSource(container.jdbcUrl, container.username, container.password))
    }

    fun register(registry: DynamicPropertyRegistry) {
        registry.add("spring.datasource.url") { container.jdbcUrl }
        registry.add("spring.datasource.username") { RUNTIME_USER }
        registry.add("spring.datasource.password") { runtimePassword }
        registry.add("spring.flyway.user") { container.username }
        registry.add("spring.flyway.password") { container.password }
    }
}

@TestConfiguration(proxyBeanMethods = false)
class TestInfrastructure {
    @Bean
    @Primary
    fun recordingEmailSender() = RecordingEmailSender()

    @Bean
    @Primary
    fun recordingPushSender() = RecordingPushSender()

    @Bean
    fun scriptedOutboxHandler() = ScriptedOutboxHandler()

    @Bean
    fun auditCoverageWebConfig(jdbc: JdbcClient) = AuditCoverageRecorder.WebConfig(jdbc)
}

/**
 * Outbox handler driven by the event's aggregate id: `ok`, `poison` (non-retryable), `fail` (retryable) or
 * `block:<n>` (waits on [gates] n, then fails, to play a worker that outlives its lease). Counts deliveries per event.
 */
class ScriptedOutboxHandler : com.fincore.shared.outbox.OutboxHandler {
    override val eventType = "test.scripted"
    val deliveries = java.util.concurrent.ConcurrentHashMap<java.util.UUID, java.util.concurrent.atomic.AtomicInteger>()
    val gates = java.util.concurrent.ConcurrentHashMap<String, java.util.concurrent.CountDownLatch>()
    val entered = java.util.concurrent.ConcurrentHashMap<String, java.util.concurrent.CountDownLatch>()

    override fun handle(event: com.fincore.shared.outbox.OutboxEvent) {
        val n = deliveries.computeIfAbsent(event.eventId) { java.util.concurrent.atomic.AtomicInteger() }.incrementAndGet()
        val script = event.aggregateId
        when {
            script == "poison" -> throw com.fincore.shared.outbox.NonRetryableEventException("unprocessable payload")
            script == "fail" -> throw IllegalStateException("downstream unavailable")
            script.startsWith("block:") && n == 1 -> {
                entered[script]?.countDown()
                check(gates.getValue(script).await(30, java.util.concurrent.TimeUnit.SECONDS)) { "gate not released" }
                throw IllegalStateException("slow worker failed after its lease expired")
            }
        }
    }
}

/** Captures push notifications instead of calling Expo; tokens in [unregistered] answer `DeviceNotRegistered`. */
class RecordingPushSender : com.fincore.notifications.PushSender {
    val sent = CopyOnWriteArrayList<com.fincore.notifications.PushMessage>()
    val unregistered: MutableSet<String> = java.util.concurrent.ConcurrentHashMap.newKeySet()

    override fun send(messages: List<com.fincore.notifications.PushMessage>) = messages.map {
        if (it.to in unregistered) com.fincore.notifications.PushTicket(false, "DeviceNotRegistered")
        else { sent += it; com.fincore.notifications.PushTicket(true) }
    }

    fun to(token: String) = sent.filter { it.to == token }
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

    /** Schema owner, for set-up the runtime login cannot do (back-dating audit rows, calling operator functions). */
    val adminJdbc: JdbcClient get() = TestDatabase.admin

    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) = TestDatabase.register(registry)
    }

    @BeforeEach
    fun resetSharedState() {
        mail.sent.clear()
        mail.failNext = 0
        mail.failFor.clear()
        rateLimiter.reset()
        outbox.drain()
    }
}
