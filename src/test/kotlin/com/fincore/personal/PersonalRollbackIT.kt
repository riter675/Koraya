package com.fincore.personal

import com.fincore.support.TestDatabase
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.flywaydb.core.Flyway
import org.junit.jupiter.api.Test
import java.io.File
import java.sql.Connection
import java.sql.DriverManager
import java.util.UUID

/**
 * The V22, V21 then V20/V19 rollback scripts (deploy/rollback) on a fresh database: it refuses while personal data exists and
 * changes nothing; on a schema without personal data it returns to version 18 exactly, and V19 + V20 apply again.
 */
class PersonalRollbackIT {
    private val script = File("deploy/rollback/R20-R19__personal_space.sql").readText()
    private val scriptV22 = File("deploy/rollback/R22__product_intelligence.sql").readText()
    private val scriptV21 = File("deploy/rollback/R21__personal_cancellation.sql").readText()

    private fun freshDatabase(): String {
        val c = TestDatabase.container
        val name = "rollback_" + UUID.randomUUID().toString().replace("-", "").take(12)
        DriverManager.getConnection(c.jdbcUrl, c.username, c.password).use { it.createStatement().execute("CREATE DATABASE $name") }
        return c.jdbcUrl.replaceAfterLast('/', name)
    }

    private fun flyway(url: String) = Flyway.configure()
        .dataSource(url, TestDatabase.container.username, TestDatabase.container.password)
        .locations("classpath:db/migration").load()

    private fun <T> connect(url: String, block: (Connection) -> T): T =
        DriverManager.getConnection(url, TestDatabase.container.username, TestDatabase.container.password).use(block)

    /** The whole script in one transaction, like psql --single-transaction. */
    private fun rollback(url: String, sql: String = script) = connect(url) { conn ->
        conn.autoCommit = false
        try {
            conn.createStatement().use { it.execute(sql) }
            conn.commit()
        } catch (e: Exception) {
            conn.rollback(); throw e
        }
    }

    private fun scalar(url: String, sql: String): Any? = connect(url) { conn ->
        conn.createStatement().use { st -> st.executeQuery(sql).use { rs -> if (rs.next()) rs.getObject(1) else null } }
    }

    @Test
    fun `rollback returns to version 18 and the migrations apply again`() {
        val url = freshDatabase()
        flyway(url).migrate()
        assertThat(flyway(url).info().current().version.version).isEqualTo("22")

        rollback(url, scriptV22)
        assertThat(flyway(url).info().current().version.version).isEqualTo("21")
        assertThat(scalar(url, """SELECT count(*) FROM information_schema.tables WHERE table_name IN ('usage_consent', 'product_event', 'feature_flag',
            'notification', 'notification_preference', 'first_steps_dismissal', 'month_review', 'insight_feedback', 'product_activation', 'product_useful_cycle')""")).isEqualTo(0L)

        rollback(url, scriptV21)
        assertThat(flyway(url).info().current().version.version).isEqualTo("20")
        assertThat(scalar(url, "SELECT count(*) FROM information_schema.columns WHERE column_name IN ('cancelled_at', 'replaces_transfer_id')")).isEqualTo(0L)
        assertThat(scalar(url, "SELECT count(*) FROM pg_proc WHERE proname = 'transfer_delete_guard'")).isEqualTo(0L)

        rollback(url)
        assertThat(flyway(url).info().current().version.version).isEqualTo("18")
        assertThat(scalar(url, "SELECT count(*) FROM information_schema.columns WHERE table_name = 'organization' AND column_name = 'kind'")).isEqualTo(0L)
        assertThat(scalar(url, "SELECT count(*) FROM information_schema.tables WHERE table_name IN ('transfer', 'balance_declaration')")).isEqualTo(0L)
        assertThat(scalar(url, "SELECT is_nullable FROM information_schema.columns WHERE table_name = 'financial_transaction' AND column_name = 'import_job_id'")).isEqualTo("NO")
        assertThat(scalar(url, "SELECT prosrc LIKE '%imported transactions cannot be deleted%' FROM pg_proc WHERE proname = 'financial_transaction_guard'")).isEqualTo(true)
        assertThat(scalar(url, "SELECT count(*) FROM pg_proc WHERE proname IN ('purge_personal_space', 'is_personal_space', 'transfer_guard')")).isEqualTo(0L)

        flyway(url).migrate()
        assertThat(flyway(url).info().current().version.version).isEqualTo("22")
        assertThat(flyway(url).validateWithResult().validationSuccessful).isTrue()
    }

    @Test
    fun `rollback refuses and changes nothing while a personal space exists`() {
        val url = freshDatabase()
        flyway(url).migrate()
        connect(url) { conn ->
            conn.createStatement().use {
                it.execute("""INSERT INTO app_user (id, email, email_normalized, password_hash, first_name, last_name, status)
                              VALUES ('00000000-0000-0000-0000-000000000001', 'a@example.test', 'a@example.test', 'x', 'Test', 'Fictif', 'ACTIVE')""")
                it.execute("""INSERT INTO organization (id, legal_name, country, created_by, kind)
                              VALUES ('00000000-0000-0000-0000-000000000002', 'Espace personnel', 'TG', '00000000-0000-0000-0000-000000000001', 'PERSONAL')""")
            }
        }
        rollback(url, scriptV22)
        rollback(url, scriptV21)
        assertThatThrownBy { rollback(url) }.hasStackTraceContaining("rollback refused: personal spaces exist")
        assertThat(flyway(url).info().current().version.version).isEqualTo("20")
        assertThat(scalar(url, "SELECT count(*) FROM organization WHERE kind = 'PERSONAL'")).isEqualTo(1L)
    }

    @Test
    fun `the V21 rollback refuses and changes nothing while a cancellation exists`() {
        val url = freshDatabase()
        flyway(url).migrate()
        connect(url) { conn ->
            conn.createStatement().use {
                it.execute("""INSERT INTO app_user (id, email, email_normalized, password_hash, first_name, last_name, status)
                              VALUES ('00000000-0000-0000-0000-000000000001', 'a@example.test', 'a@example.test', 'x', 'Test', 'Fictif', 'ACTIVE')""")
                it.execute("""INSERT INTO organization (id, legal_name, country, created_by, kind)
                              VALUES ('00000000-0000-0000-0000-000000000002', 'Espace personnel', 'TG', '00000000-0000-0000-0000-000000000001', 'PERSONAL')""")
                it.execute("""INSERT INTO financial_source (id, organization_id, name, type, created_by)
                              VALUES ('00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000002', 'Espèces', 'CASH', '00000000-0000-0000-0000-000000000001')""")
                it.execute("""INSERT INTO financial_account (id, organization_id, source_id, name, currency, created_by)
                              VALUES ('00000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000003',
                                      'Espèces', 'XOF', '00000000-0000-0000-0000-000000000001')""")
                it.execute("""INSERT INTO financial_transaction (id, organization_id, account_id, origin, recorded_by, booking_date, amount_minor, currency,
                                                                 description, dedup_fingerprint, original_data)
                              VALUES ('00000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000004',
                                      'MANUAL', '00000000-0000-0000-0000-000000000001', current_date, -100, 'XOF', 'Test', repeat('a', 64), '{}')""")
                it.execute("""UPDATE financial_transaction SET cancelled_at = now(), cancelled_by = '00000000-0000-0000-0000-000000000001',
                                     cancellation_reason = 'Doublon', excluded_at = now(), exclusion_reason = 'Doublon'
                              WHERE id = '00000000-0000-0000-0000-000000000005'""")
            }
        }
        rollback(url, scriptV22)
        assertThatThrownBy { rollback(url, scriptV21) }.hasStackTraceContaining("rollback refused: cancelled operations or transfers exist")
        assertThat(flyway(url).info().current().version.version).isEqualTo("21")
        assertThat(scalar(url, "SELECT count(*) FROM financial_transaction WHERE cancelled_at IS NOT NULL")).isEqualTo(1L)
    }
}
