package com.fincore.guidance

import com.fincore.personal.personal
import com.fincore.support.IntegrationTest
import com.fincore.support.OrgFixture
import com.fincore.support.Resp
import com.fincore.support.Session
import com.fincore.support.importCsv
import com.fincore.support.items
import com.fincore.support.orgWithAccounts
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Test
import java.time.LocalDate
import java.time.YearMonth
import java.time.ZoneId
import java.time.format.DateTimeFormatter

class GuidanceIT : IntegrationTest() {
    private val month: YearMonth = YearMonth.from(LocalDate.now(ZoneId.of("Africa/Lome"))).minusMonths(1)
    private val day = DateTimeFormatter.ofPattern("dd/MM/yyyy").format(month.atDay(5))
    private fun base(fx: OrgFixture) = "/api/v1/organizations/${fx.orgId}"
    private fun steps(fx: OrgFixture, s: Session = fx.owner) = api.get("${base(fx)}/first-steps", s.accessToken).also { check(it.status == 200) { it.raw } }
    private fun Resp.steps() = json("steps").items().associate { it.get("key").asString() to it.get("done").asBoolean() }
    private fun Resp.pending() = json("items").items().associate { it.get("key").asString() to it.get("pending").asLong() }
    private fun csv(ref: String) = "Date;Libelle;Montant;Reference\n$day;Client;100 000;$ref"
    private fun flag(key: String, enabled: Boolean) =
        adminJdbc.sql("INSERT INTO feature_flag (flag_key, enabled) VALUES (:k, :e) ON CONFLICT (flag_key) DO UPDATE SET enabled = :e").param("k", key).param("e", enabled).update()

    @AfterEach
    fun clean() { adminJdbc.sql("DELETE FROM feature_flag").update() }

    // ---------------------------------------------------------------- mapping memory

    @Test
    fun `the columns of the last accepted import are offered for the same account only`() {
        val fx = api.orgWithAccounts()
        fun suggested(account: java.util.UUID) = api.get("${base(fx)}/imports/suggested-mapping?accountId=$account", fx.owner.accessToken).also { check(it.status == 200) { it.raw } }
        fun Resp.none() = body!!.get("mapping").let { it == null || it.isNull }
        assertThat(suggested(fx.bankAccountId).none()).isTrue()
        // A rejected file teaches nothing.
        check(api.importCsv(fx, fx.bankAccountId, "Date;Libelle;Montant;Reference\npas-une-date;Client;abc;R-0").status == 202); outbox.drain()
        assertThat(suggested(fx.bankAccountId).none()).isTrue()

        check(api.importCsv(fx, fx.bankAccountId, csv("R-1")).status == 202); outbox.drain()
        val s = suggested(fx.bankAccountId)
        assertThat(s.text("mapping.bookingDate")).isEqualTo("Date")
        assertThat(s.text("mapping.dateFormat")).isEqualTo("dd/MM/yyyy")
        assertThat(s.text("format")).isEqualTo("CSV")
        assertThat(s.raw).doesNotContain("releve.csv", "Client", "100 000")
        assertThat(suggested(fx.booksAccountId).none()).`as`("another account").isTrue()

        val viewer = api.signUp(); api.addMember(fx.owner, fx.orgId, viewer, "VIEWER")
        assertThat(api.get("${base(fx)}/imports/suggested-mapping?accountId=${fx.bankAccountId}", viewer.accessToken).status).isEqualTo(403)
        val other = api.orgWithAccounts()
        assertThat(api.get("${base(other)}/imports/suggested-mapping?accountId=${fx.bankAccountId}", other.owner.accessToken).status).isEqualTo(404)

        flag("import.mapping_memory", false)
        assertThat(suggested(fx.bankAccountId).none()).`as`("switched off").isTrue()
    }

    // ---------------------------------------------------------------- first steps

    @Test
    fun `first steps come from what exists, depend on the role and can be hidden per person`() {
        val fx = api.orgWithAccounts()
        val start = steps(fx)
        assertThat(start.json("visible").asBoolean()).isTrue()
        assertThat(start.steps()).isEqualTo(mapOf("ACCOUNT_ADDED" to true, "STATEMENT_IMPORTED" to false, "SECOND_PERSON" to false, "FIRST_EXPENSE" to false, "FIRST_DECISION" to false))

        val viewer = api.signUp(); api.addMember(fx.owner, fx.orgId, viewer, "VIEWER")
        assertThat(steps(fx, viewer).json("visible").asBoolean()).`as`("a viewer has no task").isFalse()
        assertThat(steps(fx).steps()["SECOND_PERSON"]).isTrue()

        val employee = api.signUp(); api.addMember(fx.owner, fx.orgId, employee, "OPERATOR")
        assertThat(steps(fx, employee).steps().keys).containsExactly("STATEMENT_IMPORTED", "FIRST_EXPENSE")
        check(api.importCsv(fx, fx.bankAccountId, csv("S-1")).status == 202); outbox.drain()
        val e = api.post("${base(fx)}/expenses", mapOf("description" to "Taxi", "amount" to "2000", "currency" to "XOF", "expenseDate" to month.atDay(6).toString()), employee.accessToken)
        check(e.status == 201) { e.raw }
        check(api.post("${base(fx)}/expenses/${e.text("id")}/submit", null, employee.accessToken).status == 200)
        check(api.post("${base(fx)}/expenses/${e.text("id")}/approve", mapOf("note" to null), fx.owner.accessToken).status == 200)
        val end = steps(fx)
        assertThat(end.steps().values).containsOnly(true)
        assertThat(end.json("visible").asBoolean()).`as`("finished list disappears").isFalse()

        val fresh = api.orgWithAccounts()
        repeat(2) { assertThat(api.post("${base(fresh)}/first-steps/dismiss", null, fresh.owner.accessToken).json("visible").asBoolean()).isFalse() }
        assertThat(steps(fresh).json("dismissed").asBoolean()).isTrue()
        val p = api.personal()
        assertThat(api.get("${p.path}/first-steps", p.owner.accessToken).json("visible").asBoolean()).`as`("not for a personal space").isFalse()
        flag("guidance.first_steps", false)
        assertThat(steps(api.orgWithAccounts()).json("visible").asBoolean()).isFalse()
    }

    // ---------------------------------------------------------------- month review

    @Test
    fun `the month review counts what is left, asks to confirm, locks nothing and can be reopened`() {
        val fx = api.orgWithAccounts(); val t = fx.owner.accessToken
        fun get() = api.get("${base(fx)}/month-review", t).also { check(it.status == 200) { it.raw } }
        fun put(body: Any?) = api.put("${base(fx)}/month-review/$month", body, t)
        assertThat(get().text("month")).isEqualTo(month.toString())
        assertThat(get().pending()["STATEMENTS"]).isEqualTo(1)

        check(api.importCsv(fx, fx.bankAccountId, csv("M-1")).status == 202); outbox.drain()
        assertThat(get().pending()["STATEMENTS"]).isZero()
        val e = api.post("${base(fx)}/expenses", mapOf("description" to "Taxi", "amount" to "2000", "currency" to "XOF", "expenseDate" to month.atDay(6).toString()), t)
        check(api.post("${base(fx)}/expenses/${e.text("id")}/submit", null, t).status == 200)
        assertThat(get().pending()["EXPENSES"]).isEqualTo(1)
        assertThat(get().json("openItems").asInt()).isEqualTo(1)

        assertThat(put(null).code).isEqualTo("MONTH_REVIEW_OPEN_ITEMS")
        val done = put(mapOf("acknowledgeOpenItems" to true))
        assertThat(done.status).`as`(done.raw).isEqualTo(200)
        assertThat(done.json("openItemsAtCompletion").asInt()).isEqualTo(1)
        assertThat(done.text("completedByName")).isEqualTo("Ama Mensah")
        assertThat(put(mapOf("acknowledgeOpenItems" to true)).code).isEqualTo("MONTH_ALREADY_REVIEWED")
        // Nothing is locked: the month still receives a statement.
        assertThat(api.importCsv(fx, fx.booksAccountId, csv("M-2")).status).isEqualTo(202); outbox.drain()

        val reader = api.signUp(); api.addMember(fx.owner, fx.orgId, reader, "VIEWER")
        val seen = api.get("${base(fx)}/month-review?month=$month", reader.accessToken)
        if (seen.status == 200) assertThat(seen.json("canComplete").asBoolean()).isFalse()
        assertThat(api.delete("${base(fx)}/month-review/$month", reader.accessToken).status).isEqualTo(403)
        assertThat(api.delete("${base(fx)}/month-review/$month", t).status).isEqualTo(200)
        assertThat(api.delete("${base(fx)}/month-review/$month", t).status).isEqualTo(404)

        for (bad in listOf(month.plusMonths(1).toString(), "2026-13", "nov-2026", "2001-01"))
            assertThat(api.get("${base(fx)}/month-review?month=$bad", t).code).`as`(bad).isEqualTo("INVALID_MONTH")
        flag("guidance.month_review", false)
        assertThat(get().json("enabled").asBoolean()).isFalse()
        assertThat(put(mapOf("acknowledgeOpenItems" to true)).status).isEqualTo(404)
    }

    // ---------------------------------------------------------------- feedback

    @Test
    fun `one changeable answer per person, summary and month`() {
        val p = api.personal(); val t = p.owner.accessToken
        val q = "${p.path}/insight-feedback?insight=MONTHLY_SUMMARY&period=$month"
        assertThat(api.get(q, t).body!!.get("useful")?.takeUnless { it.isNull }).isNull()
        fun rate(u: Boolean) = api.put("${p.path}/insight-feedback", mapOf("insight" to "MONTHLY_SUMMARY", "period" to month.toString(), "useful" to u), t)
        assertThat(rate(true).status).isEqualTo(200); assertThat(rate(false).status).isEqualTo(200)
        assertThat(api.get(q, t).json("useful").asBoolean()).isFalse()
        assertThat(jdbc.sql("SELECT count(*) FROM insight_feedback WHERE user_id = :u").param("u", p.owner.userId).query(Long::class.java).single()).isEqualTo(1)
        assertThat(api.put("${p.path}/insight-feedback", mapOf("insight" to "MONTHLY_SUMMARY"), t).status).isEqualTo(422)
        // Deleting the personal space removes what guidance kept about it.
        val close = api.post("/api/v1/me/close", mapOf("password" to p.owner.password, "confirmation" to "FERMER MON COMPTE"), t)
        assertThat(close.status).`as`(close.raw).isEqualTo(200)
        assertThat(jdbc.sql("SELECT count(*) FROM insight_feedback WHERE user_id = :u").param("u", p.owner.userId).query(Long::class.java).single()).isZero()
    }

    @Test
    fun `measurement is unavailable by default and choices are still honoured`() {
        val s = api.signUp()
        assertThat(api.get("/api/v1/me/usage-measurement", s.accessToken).json("available").asBoolean()).isFalse()
        assertThat(api.put("/api/v1/me/usage-measurement", mapOf("granted" to true), s.accessToken).json("granted").asBoolean()).isTrue()
        api.orgWithAccounts(); outbox.drain()
        assertThat(jdbc.sql("SELECT count(*) FROM outbox_event WHERE event_type = 'product.event.recorded' AND payload::text LIKE :u").param("u", "%${s.userId}%")
            .query(Long::class.java).single()).isZero()
    }
}
