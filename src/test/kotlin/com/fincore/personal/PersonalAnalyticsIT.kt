package com.fincore.personal

import com.fincore.support.IntegrationTest
import com.fincore.support.items
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import tools.jackson.databind.JsonNode
import java.time.LocalDate

/**
 * Decision D2: the analytics breakdowns follow the overview's rules exactly, so every breakdown adds up to
 * /personal-overview. The frontend draws them and never computes a financial figure itself. Synthetic data only.
 */
class PersonalAnalyticsIT : IntegrationTest() {
    private val today: LocalDate = LocalDate.now()
    private val from: LocalDate = today.minusDays(40)

    private fun JsonNode.long(f: String) = get(f).asLong()
    private fun sum(nodes: List<JsonNode>, f: String) = nodes.sumOf { it.long(f) }

    @Test
    fun `every breakdown adds up to the overview, with excluded, cancelled and transfer amounts left out`() {
        val p = api.personal(bankCurrency = "EUR")
        val t = p.owner.accessToken
        val cats = api.get("${p.path}/categories", t).body!!.items().associate { it.get("name").asString() to it.get("id").asString() }
        fun op(account: java.util.UUID, amount: Long, daysAgo: Long, category: String? = null) = api.post("${p.path}/transactions/declared",
            mapOf("accountId" to account, "bookingDate" to today.minusDays(daysAgo).toString(), "amountMinor" to amount, "description" to "Op",
                "categoryId" to category?.let { cats.getValue(it) }), t).also { check(it.status == 201) { it.raw } }

        op(p.momo, 250_000, 35, "Salaire et revenus")
        op(p.cash, -12_000, 34, "Alimentation")
        op(p.cash, -3_500, 2, "Alimentation")
        op(p.momo, -8_000, 2, "Transport")
        op(p.cash, 5_000, 1)                     // uncategorized income
        op(p.cash, -2_000, 1, "Tontine")
        op(p.cash, 3_000, 1, "Tontine")
        val excluded = op(p.cash, -99_000, 3, "Loisirs")
        assertThat(api.call("PUT", "${p.path}/transactions/${excluded.id()}/exclusion", mapOf("reason" to "Doublon"), t, ifMatch(excluded.version())).status).isEqualTo(200)
        val cancelled = op(p.momo, -77_000, 3, "Santé")
        assertThat(api.post("${p.path}/transactions/${cancelled.id()}/cancellation", mapOf("reason" to "Erreur"), t, ifMatch(cancelled.version())).status).isEqualTo(200)
        // Same-currency transfer with a 500 fee, a cancelled one, and one across currencies (no fee, no rate).
        assertThat(api.post("${p.path}/transfers", mapOf("fromAccountId" to p.momo, "toAccountId" to p.cash, "amountMinor" to 50_000,
            "receivedAmountMinor" to 49_500, "bookingDate" to today.minusDays(33).toString()), t).status).isEqualTo(201)
        val wrong = api.post("${p.path}/transfers", mapOf("fromAccountId" to p.momo, "toAccountId" to p.cash, "amountMinor" to 10_000,
            "receivedAmountMinor" to 9_000, "bookingDate" to today.minusDays(2).toString()), t)
        assertThat(api.post("${p.path}/transfers/${wrong.text("id")}/cancellation", mapOf("reason" to "Jamais fait"), t).status).isEqualTo(200)
        assertThat(api.post("${p.path}/transfers", mapOf("fromAccountId" to p.momo, "toAccountId" to p.bank, "amountMinor" to 65_596,
            "receivedAmountMinor" to 10_000, "bookingDate" to today.minusDays(2).toString()), t).status).isEqualTo(201)

        val overview = api.get("${p.path}/personal-overview?from=$from&to=$today", t).json("byCurrency").items().single { it.get("currency").asString() == "XOF" }
        val r = api.get("${p.path}/personal-analytics?from=$from&to=$today", t)
        assertThat(r.status).`as`(r.raw).isEqualTo(200)
        assertThat(r.json("byCurrency").items().map { it.get("currency").asString() }).containsExactly("XOF")
        val xof = r.json("byCurrency").items().single()

        // The headline figures are the overview's.
        assertThat(xof.long("incomeMinor")).isEqualTo(overview.long("incomeMinor")).isEqualTo(258_000)
        assertThat(xof.long("expensesMinor")).isEqualTo(overview.long("expensesMinor")).isEqualTo(25_500)
        assertThat(xof.long("transferFeesMinor")).isEqualTo(overview.long("transferFeesMinor")).isEqualTo(500)

        // By category: per direction, adds up; uncategorized appears with no id; ANY splits in and out.
        val cat = xof.get("byCategory").items()
        assertThat(sum(cat.filter { it.get("direction").asString() == "IN" }, "amountMinor")).isEqualTo(258_000)
        assertThat(sum(cat.filter { it.get("direction").asString() == "OUT" }, "amountMinor")).isEqualTo(25_500)
        val food = cat.single { it.get("categoryName")?.asString() == "Alimentation" }
        assertThat(food.long("amountMinor") to food.long("operations")).isEqualTo(15_500L to 2L)
        assertThat(cat.filter { it.get("categoryName")?.asString() == "Tontine" }.map { "${it.get("direction").asString()}:${it.long("amountMinor")}" })
            .containsExactlyInAnyOrder("IN:3000", "OUT:2000")
        assertThat(cat.single { it.get("categoryId")?.isNull ?: true }.long("amountMinor")).isEqualTo(5_000)
        assertThat(cat.map { it.get("categoryName")?.asString() }).doesNotContain("Loisirs", "Santé")

        // By account: the fee sits on the outgoing account.
        val acc = xof.get("byAccount").items().associateBy { it.get("accountId").asString() }
        assertThat(sum(acc.values.toList(), "incomeMinor")).isEqualTo(258_000)
        assertThat(sum(acc.values.toList(), "expensesMinor")).isEqualTo(25_500)
        assertThat(acc.getValue(p.momo.toString()).long("transferFeesMinor")).isEqualTo(500)
        assertThat(acc.getValue(p.cash.toString()).long("transferFeesMinor")).isZero()

        // By account and category, fees included as their own rows.
        val ac = xof.get("byAccountCategory").items()
        val feeRows = ac.filter { it.get("transferFees").asBoolean() }
        assertThat(feeRows.map { it.get("accountId").asString() to it.long("amountMinor") }).containsExactly(p.momo.toString() to 500L)
        assertThat(sum(ac.filter { !it.get("transferFees").asBoolean() && it.get("direction").asString() == "OUT" }, "amountMinor")).isEqualTo(25_500)
        assertThat(sum(ac.filter { it.get("direction").asString() == "IN" }, "amountMinor")).isEqualTo(258_000)

        // By day and by month: same totals, fee in the period of the outgoing leg.
        for (series in listOf("byDay", "byMonth")) {
            val s = xof.get(series).items()
            assertThat(sum(s, "incomeMinor")).`as`(series).isEqualTo(258_000)
            assertThat(sum(s, "expensesMinor")).`as`(series).isEqualTo(25_500)
            assertThat(sum(s, "transferFeesMinor")).`as`(series).isEqualTo(500)
        }
        assertThat(xof.get("byDay").items().single { it.long("transferFeesMinor") > 0 }.get("period").asString()).isEqualTo(today.minusDays(33).toString())
        assertThat(xof.get("byMonth").items().map { it.get("period").asString() }).allMatch { it.matches(Regex("\\d{4}-\\d{2}")) }

        // A shorter period is a subset of the same rules.
        val recent = api.get("${p.path}/personal-analytics?from=${today.minusDays(5)}&to=$today", t).json("byCurrency").items().single()
        assertThat(recent.long("incomeMinor") to recent.long("expensesMinor")).isEqualTo(8_000L to 13_500L)
        assertThat(recent.long("transferFeesMinor")).isZero()

        assertThat(api.get("${p.path}/personal-analytics?from=$today&to=$from", t).status).isEqualTo(422)
        assertThat(api.get("${p.path}/personal-analytics?from=${today.minusYears(6)}&to=$today", t).code).isEqualTo("PERIOD_TOO_LONG")
    }

    @Test
    fun `analytics are personal-only and private to the owner, and archived accounts are reported (review R5)`() {
        val p = api.personal()
        val stranger = api.signUp()
        assertThat(api.get("${p.path}/personal-analytics", stranger.accessToken).status).isEqualTo(404)

        assertThat(api.declare(p, p.momo, 4_000, "Reçu").status).isEqualTo(201)
        assertThat(api.get("${p.path}/balances", p.owner.accessToken).json("archivedAccountsLeftOut").asInt()).isZero()
        assertThat(api.delete("${p.path}/accounts/${p.momo}", p.owner.accessToken).status).isEqualTo(204)
        val balances = api.get("${p.path}/balances", p.owner.accessToken)
        assertThat(balances.json("archivedAccountsLeftOut").asInt()).isEqualTo(1)
        assertThat(balances.json("accounts").items().map { it.get("accountId").asString() }).doesNotContain(p.momo.toString())
    }
}
