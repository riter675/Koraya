package com.fincore.reminders

import com.fincore.notifications.NotificationCentre
import com.fincore.notifications.NotificationKind
import com.fincore.personal.declare
import com.fincore.personal.personal
import com.fincore.shared.features.FeatureFlags
import com.fincore.shared.infrastructure.PersonalFeature
import com.fincore.support.IntegrationTest
import com.fincore.support.Session
import com.fincore.support.importCsv
import com.fincore.support.items
import com.fincore.support.orgWithAccounts
import io.micrometer.core.instrument.MeterRegistry
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import java.util.UUID

class ReminderIT : IntegrationTest() {
    @Autowired lateinit var centre: NotificationCentre
    @Autowired lateinit var flags: FeatureFlags
    @Autowired lateinit var personal: PersonalFeature
    @Autowired lateinit var meters: MeterRegistry

    @AfterEach
    fun clean() { adminJdbc.sql("DELETE FROM feature_flag").update() }

    private fun runAt(day: String) = ReminderService(jdbc, centre, flags, personal, meters, Clock.fixed(Instant.parse("${day}T07:00:00Z"), ZoneOffset.UTC)).run()
    private fun inbox(s: Session) = api.get("/api/v1/me/notifications", s.accessToken).also { check(it.status == 200) { it.raw } }
    private fun kinds(s: Session) = inbox(s).json("items").items().map { it.get("kind").asString() }
    private fun prefer(s: Session, kind: String, inApp: Boolean, email: Boolean) =
        api.put("/api/v1/me/notification-preferences/$kind", mapOf("inApp" to inApp, "email" to email), s.accessToken).also { check(it.status == 200) { it.raw } }
    private fun mails(s: Session) = mail.sent.filter { it.to == s.email && "rappel" in it.body }

    @Test
    fun `defaults are quiet and someone else's wait is the only thing shown`() {
        val s = api.signUp()
        val prefs = api.get("/api/v1/me/notification-preferences", s.accessToken).body!!.items().associate { it.get("kind").asString() to (it.get("inApp").asBoolean() to it.get("email").asBoolean()) }
        assertThat(prefs).isEqualTo(mapOf("APPROVALS_WAITING" to (true to false), "MONTH_REVIEW_DUE" to (false to false), "MONTHLY_SUMMARY" to (false to false)))
        assertThat(api.put("/api/v1/me/notification-preferences/SPAM", mapOf("inApp" to true, "email" to true), s.accessToken).status).isIn(400, 404)
    }

    @Test
    fun `an expense waiting reaches those who can decide, never its author, and nobody once decided`() {
        val fx = api.orgWithAccounts(); val base = "/api/v1/organizations/${fx.orgId}"
        val employee = api.signUp(); api.addMember(fx.owner, fx.orgId, employee, "OPERATOR")
        val e = api.post("$base/expenses", mapOf("description" to "Hôtel de Kofi", "amount" to "45000", "currency" to "XOF", "expenseDate" to "2026-11-06"), employee.accessToken)
        check(api.post("$base/expenses/${e.text("id")}/submit", null, employee.accessToken).status == 200)
        runAt(LocalDate.now(ZoneOffset.UTC).toString())
        assertThat(kinds(fx.owner)).`as`("less than a day").isEmpty()

        prefer(fx.owner, "APPROVALS_WAITING", inApp = true, email = true)
        val later = LocalDate.now(ZoneOffset.UTC).plusDays(3)
        runAt(later.toString()); runAt(later.toString()); outbox.drain()
        assertThat(kinds(fx.owner)).containsExactly("APPROVALS_WAITING")
        assertThat(kinds(employee)).isEmpty()
        assertThat(mails(fx.owner)).hasSize(1)
        assertThat(mails(fx.owner).single().let { it.subject + it.body }).doesNotContain("Kofi", "45000", "45 000", "Societe Test").contains("/app/rappels")

        val id = inbox(fx.owner).json("items.0.id").asString()
        assertThat(api.post("/api/v1/me/notifications/$id/read", null, employee.accessToken).status).isEqualTo(404)
        repeat(2) { assertThat(api.post("/api/v1/me/notifications/$id/read", null, fx.owner.accessToken).json("unread").asLong()).isZero() }
        check(api.post("$base/expenses/${e.text("id")}/approve", mapOf("note" to null), fx.owner.accessToken).status == 200)
        runAt(later.plusDays(1).toString())
        assertThat(kinds(fx.owner)).hasSize(1)
    }

    @Test
    fun `month reminders follow their window, the choice, the work done and the switch`() {
        val fx = api.orgWithAccounts()
        prefer(fx.owner, "MONTH_REVIEW_DUE", inApp = true, email = false)
        check(api.importCsv(fx, fx.bankAccountId, "Date;Libelle;Montant;Reference\n05/10/2026;Client;100;MR-1").status == 202); outbox.drain()
        runAt("2026-11-02"); runAt("2026-11-11")
        assertThat(kinds(fx.owner)).`as`("outside 3-10").isEmpty()
        adminJdbc.sql("INSERT INTO feature_flag (flag_key, enabled) VALUES ('notifications.reminders', false)").update()
        runAt("2026-11-03")
        assertThat(kinds(fx.owner)).`as`("switched off").isEmpty()
        clean()
        runAt("2026-11-03"); runAt("2026-11-04")
        assertThat(kinds(fx.owner)).containsExactly("MONTH_REVIEW_DUE")
        assertThat(inbox(fx.owner).text("items.0.period")).isEqualTo("2026-10")

        val done = api.orgWithAccounts()
        prefer(done.owner, "MONTH_REVIEW_DUE", inApp = true, email = false)
        check(api.importCsv(done, done.bankAccountId, "Date;Libelle;Montant;Reference\n05/10/2026;Client;100;MR-2").status == 202); outbox.drain()
        check(api.put("/api/v1/organizations/${done.orgId}/month-review/2026-10", mapOf("acknowledgeOpenItems" to true), done.owner.accessToken).status == 200)
        runAt("2026-11-05")
        assertThat(kinds(done.owner)).`as`("already reviewed").isEmpty()
    }

    @Test
    fun `the personal summary is announced only on request and only for a month with operations`() {
        val silent = api.personal(); val asked = api.personal(); val empty = api.personal()
        for (p in listOf(silent, asked)) check(api.declare(p, p.cash, -1500, date = LocalDate.of(2026, 10, 7)).status == 201)
        for (p in listOf(asked, empty)) prefer(p.owner, "MONTHLY_SUMMARY", inApp = true, email = false)
        runAt("2026-11-02")
        assertThat(kinds(asked.owner)).containsExactly("MONTHLY_SUMMARY")
        assertThat(inbox(asked.owner).json("items.0").get("organizationName")?.takeUnless { it.isNull }).isNull()
        assertThat(kinds(silent.owner)).isEmpty(); assertThat(kinds(empty.owner)).isEmpty()
    }

    @Test
    fun `emails stop at two a week, and for good after three without a return`() {
        val fx = api.orgWithAccounts(); val s = fx.owner
        prefer(s, "APPROVALS_WAITING", inApp = false, email = true)
        fun remind(key: String) = centre.remind(s.userId, fx.orgId, NotificationKind.APPROVALS_WAITING, key)
        fun age(days: Int) = adminJdbc.sql("UPDATE notification SET created_at = created_at - make_interval(days => :d) WHERE user_id = :u").param("d", days).param("u", s.userId).update()
        assertThat(remind("k1")).isTrue(); assertThat(remind("k1")).`as`("same key").isFalse()
        assertThat(remind("k2")).isTrue(); assertThat(remind("k3")).`as`("third this week").isFalse()
        age(8); assertThat(remind("k4")).isTrue(); age(8)
        adminJdbc.sql("UPDATE user_session SET last_seen_at = now() - interval '60 days' WHERE user_id = :u").param("u", s.userId).update()
        assertThat(remind("k5")).`as`("never came back").isFalse()
        adminJdbc.sql("UPDATE user_session SET last_seen_at = now() WHERE user_id = :u").param("u", s.userId).update()
        assertThat(remind("k6")).`as`("came back").isTrue()
        prefer(s, "APPROVALS_WAITING", inApp = false, email = false); age(8)
        assertThat(remind("k7")).isFalse()
        assertThat(centre.remind(UUID.randomUUID(), fx.orgId, NotificationKind.APPROVALS_WAITING, "x")).isFalse()
    }
}
