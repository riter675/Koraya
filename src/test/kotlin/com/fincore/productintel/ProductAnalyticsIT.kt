package com.fincore.productintel

import com.fincore.personal.declare
import com.fincore.personal.openPersonalSpace
import com.fincore.personal.personalAccount
import com.fincore.personal.personal
import com.fincore.support.IntegrationTest
import com.fincore.support.Session
import com.fincore.support.importCsv
import com.fincore.support.items
import com.fincore.support.orgWithAccounts
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.test.context.TestPropertySource
import org.springframework.transaction.support.TransactionTemplate
import java.time.Instant
import java.time.LocalDate
import java.time.temporal.ChronoUnit
import java.util.UUID

/** Usage measurement switched on, as an operator would after the notice is published. */
@TestPropertySource(properties = [
    "fincore.product-analytics.enabled=true",
    "fincore.product-analytics.pseudonym-key=BwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwc=", // test-only key
])
class ProductAnalyticsIT : IntegrationTest() {
    @Autowired lateinit var pseudonyms: Pseudonyms
    @Autowired lateinit var tx: TransactionTemplate
    private val path = "/api/v1/me/usage-measurement"

    private fun choose(s: Session, granted: Boolean) = api.put(path, mapOf("granted" to granted), s.accessToken).also { check(it.status == 200) { it.raw } }
    private fun names(s: Session): List<String> = jdbc.sql("SELECT name FROM product_event WHERE subject_key = :s ORDER BY occurred_at, name")
        .param("s", pseudonyms.subject(s.userId)).query(String::class.java).list().filterNotNull()
    private fun events() = jdbc.sql("SELECT count(*) FROM product_event").query(Long::class.java).single()!!

    @AfterEach
    fun clean() { adminJdbc.sql("DELETE FROM feature_flag").update(); adminJdbc.sql("DELETE FROM product_event").update() }

    @Test
    fun `nothing is recorded before a choice nor after a refusal`() {
        val before = events()
        val p = api.personal()
        assertThat(api.declare(p, p.cash, -1500).status).isEqualTo(201)
        val first = api.get(path, p.owner.accessToken)
        assertThat(first.json("available").asBoolean()).isTrue()
        assertThat(first.body!!.get("granted")?.takeUnless { it.isNull }).isNull()
        choose(p.owner, false)
        api.declare(p, p.cash, -1500)
        outbox.drain()
        assertThat(events()).isEqualTo(before)
        assertThat(jdbc.sql("SELECT count(*) FROM outbox_event WHERE event_type = 'product.event.recorded' AND payload::text LIKE :u")
            .param("u", "%${p.owner.userId}%").query(Long::class.java).single()).isZero()
        assertThat(api.put(path, emptyMap<String, Any>(), p.owner.accessToken).status).isEqualTo(422)
    }

    @Test
    fun `after agreement events carry no identity, amount nor label, in the event store or the outbox`() {
        val p = api.personal()
        choose(p.owner, true)
        assertThat(api.declare(p, p.cash, -987_654, "Loyer de Kofi").status).isEqualTo(201)
        outbox.drain()
        assertThat(names(p.owner)).containsExactlyInAnyOrder("measurement_started", "operation_recorded")
        val rows = jdbc.sql("SELECT to_jsonb(e)::text FROM product_event e WHERE subject_key = :s").param("s", pseudonyms.subject(p.owner.userId))
            .query(String::class.java).list().joinToString()
        assertThat(rows).contains("PERSONAL", "OUT").doesNotContain("987654", "Kofi", p.owner.userId.toString(), p.spaceId.toString(), p.owner.email)
        assertThat(jdbc.sql("SELECT count(*) FROM outbox_event WHERE event_type = 'product.event.recorded' AND payload::text LIKE :u")
            .param("u", "%${p.owner.userId}%").query(Long::class.java).single()).`as`("payload erased after use").isZero()
    }

    @Test
    fun `withdrawing erases past events, including the ones still queued, and is audited`() {
        val p = api.personal()
        choose(p.owner, true)
        api.declare(p, p.cash, -1500)
        outbox.drain()
        assertThat(names(p.owner)).isNotEmpty()
        api.declare(p, p.cash, -1600) // queued, not yet handled
        choose(p.owner, false)
        outbox.drain()
        assertThat(names(p.owner)).isEmpty()
        assertThat(jdbc.sql("SELECT action FROM audit_event WHERE actor_user_id = :u AND action LIKE 'usage_measurement.%' ORDER BY occurred_at").param("u", p.owner.userId)
            .query(String::class.java).list()).containsExactly("usage_measurement.granted", "usage_measurement.refused")
    }

    @Test
    fun `a business operation that rolls back leaves no event, and a machine client is not measured`() {
        val fx = api.orgWithAccounts()
        choose(fx.owner, true)
        outbox.drain()
        val base = "/api/v1/organizations/${fx.orgId}"
        assertThat(api.post("$base/accounts", mapOf("sourceId" to UUID.randomUUID(), "name" to "X", "currency" to "XOF"), fx.owner.accessToken).status).isEqualTo(404)
        assertThat(api.importCsv(fx, fx.bankAccountId, "Date;Libelle;Montant;Reference\n05/11/2026;Client;100;A-1").status).isEqualTo(202)
        outbox.drain()
        assertThat(names(fx.owner)).containsExactlyInAnyOrder("measurement_started", "import_submitted", "import_finished")
        val key = api.post("$base/api-keys", mapOf("name" to "ERP", "scopes" to listOf("REPORT_READ", "REPORT_EXPORT")), fx.owner.accessToken)
        if (key.status == 201) {
            api.get("$base/reports/cash-flow/export?from=2026-11-01&to=2026-11-30&format=CSV", key.text("secret"))
            outbox.drain()
            assertThat(names(fx.owner)).doesNotContain("report_exported")
        }
    }

    @Test
    fun `the person's export contains their events and closing the account erases them`() {
        val s = api.signUp()
        choose(s, true)
        val space = api.openPersonalSpace(s)
        api.personalAccount(s, space, "CASH", "Espèces")
        outbox.drain()
        val export = api.get("/api/v1/me/data-export", s.accessToken)
        assertThat(export.json("guidance.usageMeasurement.granted").asBoolean()).isTrue()
        assertThat(export.json("guidance.usageEvents").items().map { it.get("name").asString() }).containsExactlyInAnyOrder("space_created", "account_added")
        val subject = pseudonyms.subject(s.userId)
        val close = api.post("/api/v1/me/close", mapOf("password" to s.password, "confirmation" to "FERMER MON COMPTE"), s.accessToken)
        assertThat(close.status).`as`(close.raw).isEqualTo(200)
        outbox.drain()
        assertThat(jdbc.sql("SELECT count(*) FROM product_event WHERE subject_key = :s").param("s", subject).query(Long::class.java).single()).isZero()
        assertThat(jdbc.sql("SELECT count(*) FROM usage_consent WHERE user_id = :u").param("u", s.userId).query(Long::class.java).single()).isZero()
    }

    @Test
    fun `tenant requests can neither read events nor change a choice or a flag`() {
        for (sql in listOf("SELECT count(*) FROM product_event", "DELETE FROM usage_consent", "UPDATE feature_flag SET enabled = false", "SELECT count(*) FROM product_activation")) {
            assertThatThrownBy {
                tx.execute { it.setRollbackOnly(); jdbc.sql("SET LOCAL ROLE fincore_app").update(); if (sql.startsWith("SELECT")) jdbc.sql(sql).query(Long::class.java).single() else jdbc.sql(sql).update() }
            }.`as`(sql).rootCause().hasMessageContaining("permission denied")
        }
    }

    @Test
    fun `a running experiment labels events with its arm`() {
        adminJdbc.sql("INSERT INTO feature_flag (flag_key, kind, enabled, rollout_percent) VALUES ('personal.first_operation', 'EXPERIMENT', true, 0)").update()
        val p = api.personal()
        choose(p.owner, true); api.declare(p, p.cash, -1500); outbox.drain()
        assertThat(jdbc.sql("SELECT DISTINCT experiments ->> 'personal.first_operation' FROM product_event WHERE subject_key = :s")
            .param("s", pseudonyms.subject(p.owner.userId)).query(String::class.java).list()).containsExactly("control")
        assertThat(api.get("${p.path}/features", p.owner.accessToken).json("firstOperation").asBoolean()).isFalse()
    }

    // ---------------------------------------------------------------- definitions of the measures

    private fun event(space: String, kind: String, name: String, at: Instant, props: String = "{}") = adminJdbc.sql(
        "INSERT INTO product_event (event_id, occurred_at, name, subject_key, space_key, space_kind, properties) VALUES (:i, :a, :n, :s, :s, :k, CAST(:p AS jsonb))")
        .param("i", UUID.randomUUID()).param("a", java.sql.Timestamp.from(at)).param("n", name).param("s", space).param("k", kind).param("p", props).update()
    private fun activated(space: String) = adminJdbc.sql("SELECT activated FROM product_activation WHERE space_key = :s").param("s", space).query(Boolean::class.java).single()
    private fun key(c: Char) = c.toString().repeat(64)

    @Test
    fun `activation and useful cycles follow their written definitions`() {
        val t0 = LocalDate.of(2026, 11, 2).atTime(9, 0).toInstant(java.time.ZoneOffset.UTC) // a Monday
        fun d(days: Long) = t0.plus(days, ChronoUnit.DAYS)
        // Organization: import accepted and a decision within 14 days.
        event(key('a'), "BUSINESS", "space_created", t0); event(key('a'), "BUSINESS", "import_finished", d(1), """{"result":"COMPLETED"}"""); event(key('a'), "BUSINESS", "match_decided", d(5))
        event(key('b'), "BUSINESS", "space_created", t0); event(key('b'), "BUSINESS", "import_finished", d(1), """{"result":"REJECTED"}"""); event(key('b'), "BUSINESS", "match_decided", d(5))
        event(key('c'), "BUSINESS", "space_created", t0); event(key('c'), "BUSINESS", "import_finished", d(1), """{"result":"COMPLETED"}"""); event(key('c'), "BUSINESS", "expense_decided", d(20))
        assertThat(listOf(activated(key('a')), activated(key('b')), activated(key('c')))).containsExactly(true, false, false)
        // Personal: a balance and three operations on two days within 7 days.
        event(key('d'), "PERSONAL", "space_created", t0); event(key('d'), "PERSONAL", "balance_declared", d(0))
        event(key('d'), "PERSONAL", "operation_recorded", d(0)); event(key('d'), "PERSONAL", "operation_recorded", d(0)); event(key('d'), "PERSONAL", "operation_recorded", d(2))
        event(key('e'), "PERSONAL", "space_created", t0); event(key('e'), "PERSONAL", "balance_declared", d(0))
        repeat(3) { event(key('e'), "PERSONAL", "operation_recorded", d(0)) } // one day only
        assertThat(listOf(activated(key('d')), activated(key('e')))).containsExactly(true, false)
        // Opening the application is never a useful cycle; several tasks in one cycle count once.
        event(key('d'), "PERSONAL", "notification_read", d(14))
        assertThat(adminJdbc.sql("SELECT count(*) FROM product_useful_cycle WHERE space_key = :s").param("s", key('d')).query(Long::class.java).single()).isEqualTo(1)
        event(key('d'), "PERSONAL", "operation_recorded", d(8))
        assertThat(adminJdbc.sql("SELECT count(*) FROM product_useful_cycle WHERE space_key = :s").param("s", key('d')).query(Long::class.java).single()).isEqualTo(2)
    }
}
