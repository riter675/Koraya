package com.fincore.personal

import com.fincore.support.IntegrationTest
import com.fincore.support.Resp
import com.fincore.support.importCsv
import com.fincore.support.items
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import java.time.LocalDate
import java.util.UUID

/**
 * P3 backend (decision D1, P1 review R1-R3): definitive and traceable cancellation of declared operations and
 * transfers, correction of a transfer by replacement, immutable transfers, idempotent balance declarations and
 * categories that match the direction of their operations. Synthetic data only.
 */
class PersonalCancellationIT : IntegrationTest() {
    private val today: LocalDate = LocalDate.now()

    private fun flows(p: PersonalFixture) =
        api.get("${p.path}/personal-overview?from=${today.minusDays(30)}&to=$today", p.owner.accessToken)
            .also { check(it.status == 200) { it.raw } }.json("byCurrency").items().firstOrNull { it.get("currency").asString() == "XOF" }

    private fun flowsOf(p: PersonalFixture, field: String) = flows(p)?.get(field)?.asLong() ?: 0L

    private fun balance(p: PersonalFixture, account: UUID) = api.get("${p.path}/balances", p.owner.accessToken).json("accounts").items()
        .single { it.get("accountId").asString() == account.toString() }.get("flowsSinceMinor").asLong()

    private fun tx(p: PersonalFixture, id: UUID) = api.get("${p.path}/transactions/$id", p.owner.accessToken).json("transaction")

    private fun auditCount(org: UUID, action: String): Long =
        adminJdbc.sql("SELECT count(*) FROM audit_event WHERE organization_id = :o AND action = :a").param("o", org).param("a", action).query(Long::class.java).single()

    private fun cancel(p: PersonalFixture, id: UUID, version: Long, reason: String = "Saisie en double"): Resp =
        api.post("${p.path}/transactions/$id/cancellation", mapOf("reason" to reason), p.owner.accessToken, ifMatch(version))

    @Test
    fun `a cancelled operation is kept, counts nowhere, is traced and never changes again`() {
        val p = api.personal()
        val t = p.owner.accessToken
        val keep = api.declare(p, p.cash, -1_500, "Pain")
        val wrong = api.declare(p, p.cash, -4_000, "Taxi saisi deux fois")
        assertThat(flowsOf(p, "expensesMinor")).isEqualTo(5_500)
        val id = wrong.id()

        assertThat(cancel(p, id, wrong.version(), "x").code).isEqualTo("VALIDATION_ERROR")
        assertThat(cancel(p, id, wrong.version() + 7).code).isEqualTo("CONCURRENT_MODIFICATION")
        val cancelled = cancel(p, id, wrong.version())
        assertThat(cancelled.status).`as`(cancelled.raw).isEqualTo(200)
        assertThat(cancelled.headers["ETag"]).isEqualTo("\"${cancelled.version()}\"")
        assertThat(cancelled.text("cancellationReason")).isEqualTo("Saisie en double")
        assertThat(cancelled.body!!.get("cancelledAt").isNull).isFalse()
        assertThat(cancelled.json("excluded").asBoolean()).isTrue()
        // The original values are kept as they were.
        assertThat(cancelled.json("amountMinor").asLong()).isEqualTo(-4_000)
        assertThat(cancelled.text("description")).isEqualTo("Taxi saisi deux fois")

        // Out of every total, at once.
        assertThat(flowsOf(p, "expensesMinor")).isEqualTo(1_500)
        assertThat(balance(p, p.cash)).isEqualTo(-1_500)

        // Traced: history entry with the reason, audit event, visible with its own filter.
        val detail = api.get("${p.path}/transactions/$id", t)
        assertThat(detail.json("changes").items().map { "${it.get("field").asString()}:${it.get("newValue").asString()}:${it.get("reason").asString()}" })
            .contains("cancelled:true:Saisie en double")
        assertThat(auditCount(p.spaceId, "transaction.cancelled")).isEqualTo(1)
        val onlyCancelled = api.get("${p.path}/transactions?cancelled=true", t)
        assertThat(onlyCancelled.json("items").items().map { it.get("id").asString() }).containsExactly(id.toString())
        assertThat(api.get("${p.path}/transactions?cancelled=false", t).json("items").items().map { it.get("id").asString() })
            .containsExactly(keep.text("id"))

        // Never again: no second cancellation, no edit, no re-inclusion, no new category.
        val v = cancelled.version()
        assertThat(cancel(p, id, v).let { it.status to it.code }).isEqualTo(409 to "ALREADY_CANCELLED")
        assertThat(api.patch("${p.path}/transactions/$id/declared", mapOf("amountMinor" to -3_000, "reason" to "Retour"), t, ifMatch(v)).code).isEqualTo("CANCELLED")
        assertThat(api.call("DELETE", "${p.path}/transactions/$id/exclusion", null, t, ifMatch(v)).code).isEqualTo("CANCELLED")
        val transport = api.get("${p.path}/categories", t).body!!.items().single { it.get("name").asString() == "Transport" }.get("id").asString()
        assertThat(api.patch("${p.path}/transactions/$id/category", mapOf("categoryId" to transport), t).code).isEqualTo("CANCELLED")

        // The database holds it too, whatever the code path.
        assertThatThrownBy { adminJdbc.sql("UPDATE financial_transaction SET excluded_at = NULL, exclusion_reason = NULL WHERE id = :i").param("i", id).update() }
            .hasStackTraceContaining("a cancelled transaction never changes")
        assertThatThrownBy { adminJdbc.sql("UPDATE financial_transaction SET cancelled_at = NULL WHERE id = :i").param("i", id).update() }
            .hasStackTraceContaining("a cancelled transaction never changes")
        assertThatThrownBy { adminJdbc.sql("DELETE FROM financial_transaction WHERE id = :i").param("i", id).update() }
            .hasStackTraceContaining("cannot be deleted")
    }

    @Test
    fun `imported rows and transfer legs are not cancelled one by one`() {
        val p = api.personal()
        val t = p.owner.accessToken
        val ref = "R-" + UUID.randomUUID().toString().take(8)
        assertThat(api.importCsv(p.asOrg(), p.bank, "Date;Libelle;Montant;Reference\n${today.minusDays(1).let { "%02d/%02d/%d".format(it.dayOfMonth, it.monthValue, it.year) }};Frais;-1 000;$ref\n").status).isEqualTo(202)
        outbox.drain()
        val imported = api.get("${p.path}/transactions?accountId=${p.bank}&reference=$ref", t).json("items.0")
        assertThat(cancel(p, UUID.fromString(imported.get("id").asString()), imported.get("version").asLong()).code).isEqualTo("IMPORTED_NOT_CANCELLABLE")

        val transfer = api.post("${p.path}/transfers", mapOf("fromAccountId" to p.momo, "toAccountId" to p.cash, "amountMinor" to 10_000, "bookingDate" to today.toString()), t)
        val leg = transfer.json("outgoing")
        assertThat(cancel(p, UUID.fromString(leg.get("id").asString()), leg.get("version").asLong()).code).isEqualTo("TRANSFER_LEG")

        // A transfer with an imported leg is unlinked, never cancelled.
        val credit = api.declare(p, p.cash, 1_000, "Retrait au guichet").id()
        val linked = api.post("${p.path}/transfers/links", mapOf("outgoingTransactionId" to imported.get("id").asString(), "incomingTransactionId" to credit), t)
        assertThat(linked.status).isEqualTo(201)
        assertThat(api.post("${p.path}/transfers/${linked.text("id")}/cancellation", mapOf("reason" to "Erreur"), t).code).isEqualTo("IMPORTED_LEG")
        assertThatThrownBy {
            adminJdbc.sql("UPDATE transfer SET cancelled_at = now(), cancelled_by = :u, cancellation_reason = 'Erreur' WHERE id = :i")
                .param("u", p.owner.userId).param("i", UUID.fromString(linked.text("id"))).update()
        }.hasStackTraceContaining("unlinked, not cancelled")
        assertThat(api.delete("${p.path}/transfers/${linked.text("id")}", t).status).isEqualTo(204)
    }

    @Test
    fun `a cancelled transfer leaves both balances and the fee at once, and is kept`() {
        val p = api.personal()
        val t = p.owner.accessToken
        val transfer = api.post("${p.path}/transfers", mapOf("fromAccountId" to p.momo, "toAccountId" to p.cash, "amountMinor" to 50_000,
            "receivedAmountMinor" to 49_500, "bookingDate" to today.toString()), t)
        assertThat(transfer.status).isEqualTo(201)
        val id = transfer.text("id")
        assertThat(balance(p, p.momo) to balance(p, p.cash)).isEqualTo(-50_000L to 49_500L)
        assertThat(flowsOf(p, "transferFeesMinor")).isEqualTo(500)

        assertThat(api.post("${p.path}/transfers/$id/cancellation", mapOf("reason" to ""), t).code).isEqualTo("VALIDATION_ERROR")
        val cancelled = api.post("${p.path}/transfers/$id/cancellation", mapOf("reason" to "Virement jamais fait"), t)
        assertThat(cancelled.status).`as`(cancelled.raw).isEqualTo(200)
        assertThat(cancelled.text("cancellationReason")).isEqualTo("Virement jamais fait")
        assertThat(cancelled.text("outgoing.cancellationReason")).isEqualTo("Virement jamais fait")
        assertThat(cancelled.json("incoming.excluded").asBoolean()).isTrue()
        assertThat(balance(p, p.momo) to balance(p, p.cash)).isEqualTo(0L to 0L)
        assertThat(flowsOf(p, "transferFeesMinor")).isZero()
        assertThat(flowsOf(p, "transfers")).isZero()
        assertThat(auditCount(p.spaceId, "transfer.cancelled")).isEqualTo(1)

        assertThat(api.post("${p.path}/transfers/$id/cancellation", mapOf("reason" to "Encore"), t).code).isEqualTo("ALREADY_CANCELLED")
        assertThat(api.delete("${p.path}/transfers/$id", t).code).isEqualTo("CANCELLED")
        assertThat(api.get("${p.path}/transfers/$id", t).text("cancellationReason")).isEqualTo("Virement jamais fait")
        assertThatThrownBy { adminJdbc.sql("DELETE FROM transfer WHERE id = :i").param("i", UUID.fromString(id)).update() }
            .hasStackTraceContaining("a cancelled transfer is kept")
    }

    @Test
    fun `a transfer is corrected by replacement, atomically and once`() {
        val p = api.personal()
        val t = p.owner.accessToken
        val first = api.post("${p.path}/transfers", mapOf("fromAccountId" to p.momo, "toAccountId" to p.cash, "amountMinor" to 20_000, "bookingDate" to today.toString()), t)
        val old = first.text("id")
        val key = mapOf("Idempotency-Key" to "fix-${UUID.randomUUID()}")
        val body = mapOf("fromAccountId" to p.momo, "toAccountId" to p.cash, "amountMinor" to 25_000, "bookingDate" to today.toString())
        val fixed = api.post("${p.path}/transfers/$old/replacement", body, t, key)
        assertThat(fixed.status).`as`(fixed.raw).isEqualTo(201)
        assertThat(fixed.text("replacesTransferId")).isEqualTo(old)
        val replay = api.post("${p.path}/transfers/$old/replacement", body, t, key)
        assertThat(replay.headers["Idempotent-Replayed"]).isEqualTo("true")
        assertThat(replay.text("id")).isEqualTo(fixed.text("id"))

        val before = api.get("${p.path}/transfers/$old", t)
        assertThat(before.text("cancellationReason")).isEqualTo("Corrigé")
        assertThat(before.text("replacedByTransferId")).isEqualTo(fixed.text("id"))
        assertThat(balance(p, p.momo) to balance(p, p.cash)).isEqualTo(-25_000L to 25_000L)
        assertThat(api.get("${p.path}/transfers", t).body!!.size()).isEqualTo(2)

        // Replaced once: a second correction of the same transfer is refused and records nothing.
        val again = api.post("${p.path}/transfers/$old/replacement", body + ("amountMinor" to 30_000), t)
        assertThat(again.code).isEqualTo("ALREADY_CANCELLED")
        assertThat(api.get("${p.path}/transfers", t).body!!.size()).isEqualTo(2)
        assertThat(balance(p, p.momo)).isEqualTo(-25_000)

        // A refused replacement leaves the old transfer active (all or nothing).
        val other = api.post("${p.path}/transfers", mapOf("fromAccountId" to p.momo, "toAccountId" to p.cash, "amountMinor" to 1_000, "bookingDate" to today.toString()), t).text("id")
        val bad = api.post("${p.path}/transfers/$other/replacement", body + ("toAccountId" to p.momo), t)
        assertThat(bad.code).isEqualTo("SAME_ACCOUNT")
        assertThat(api.get("${p.path}/transfers/$other", t).body!!.get("cancelledAt")?.isNull ?: true).isTrue()
    }

    @Test
    fun `a transfer cannot be rewritten in the database (review R1)`() {
        val p = api.personal()
        val t = p.owner.accessToken
        val id = UUID.fromString(api.post("${p.path}/transfers", mapOf("fromAccountId" to p.momo, "toAccountId" to p.cash, "amountMinor" to 1_000,
            "bookingDate" to today.toString()), t).text("id"))
        val stranger = api.signUp()
        for (set in listOf("created_by = '${stranger.userId}'", "created_at = now() - interval '1 day'", "outgoing_transaction_id = incoming_transaction_id")) {
            assertThatThrownBy { adminJdbc.sql("UPDATE transfer SET $set WHERE id = :i").param("i", id).update() }.`as`(set).hasStackTraceContaining("immutable")
        }
    }

    @Test
    fun `a balance declaration is recorded once per idempotency key (review R2)`() {
        val p = api.personal()
        val t = p.owner.accessToken
        val key = mapOf("Idempotency-Key" to "bal-${UUID.randomUUID()}")
        val body = mapOf("balanceMinor" to 12_000, "asOfDate" to today.minusDays(1).toString())
        val first = api.post("${p.path}/accounts/${p.cash}/balance-declarations", body, t, key)
        val again = api.post("${p.path}/accounts/${p.cash}/balance-declarations", body, t, key)
        assertThat(first.status to again.status).isEqualTo(201 to 201)
        assertThat(again.headers["Idempotent-Replayed"]).isEqualTo("true")
        assertThat(again.text("id")).isEqualTo(first.text("id"))
        assertThat(api.get("${p.path}/balance-declarations?accountId=${p.cash}", t).body!!.size()).isEqualTo(1)
        // Same key, different content: refused, nothing recorded.
        assertThat(api.post("${p.path}/accounts/${p.cash}/balance-declarations", body + ("balanceMinor" to 1), t, key).status).isIn(409, 422)
        assertThat(api.get("${p.path}/balance-declarations?accountId=${p.cash}", t).body!!.size()).isEqualTo(1)
    }

    @Test
    fun `in a personal space a category matches the direction of its operations (review R3)`() {
        val p = api.personal()
        val t = p.owner.accessToken
        val cats = api.get("${p.path}/categories", t).body!!.items().associate { it.get("name").asString() to it }
        val food = cats.getValue("Alimentation").get("id").asString()
        val salary = cats.getValue("Salaire et revenus").get("id").asString()
        val tontine = cats.getValue("Tontine").get("id").asString()
        fun declareIn(category: String, amount: Long) = api.post("${p.path}/transactions/declared",
            mapOf("accountId" to p.cash, "bookingDate" to today.toString(), "amountMinor" to amount, "description" to "Test", "categoryId" to category), t)

        assertThat(declareIn(food, 5_000).let { it.status to it.code }).isEqualTo(422 to "CATEGORY_KIND_MISMATCH")
        assertThat(declareIn(salary, -5_000).code).isEqualTo("CATEGORY_KIND_MISMATCH")
        assertThat(declareIn(tontine, 5_000).status).isEqualTo(201)
        assertThat(declareIn(tontine, -5_000).status).isEqualTo(201)
        val meal = declareIn(food, -3_000)
        assertThat(meal.status).isEqualTo(201)

        // Recategorizing and flipping the direction follow the same rule.
        val gift = api.declare(p, p.cash, 2_000, "Cadeau reçu").id()
        assertThat(api.patch("${p.path}/transactions/$gift/category", mapOf("categoryId" to food), t).code).isEqualTo("CATEGORY_KIND_MISMATCH")
        assertThat(api.patch("${p.path}/transactions/${meal.id()}/declared", mapOf("amountMinor" to 3_000, "reason" to "Sens"), t, ifMatch(meal.version())).code)
            .isEqualTo("CATEGORY_KIND_MISMATCH")

        // A category cannot change kind, nor absorb another, while operations would contradict it.
        val foodVersion = api.get("${p.path}/categories/$food", t).headers["ETag"]!!
        assertThat(api.patch("${p.path}/categories/$food", mapOf("kind" to "INCOME"), t, mapOf("If-Match" to foodVersion)).code).isEqualTo("CATEGORY_KIND_MISMATCH")
        assertThat(api.post("${p.path}/categories/$food/archive", mapOf("reassignTo" to salary), t).code).isEqualTo("CATEGORY_KIND_MISMATCH")
        assertThat(api.patch("${p.path}/categories/$food", mapOf("kind" to "ANY"), t, mapOf("If-Match" to foodVersion)).status).isEqualTo(200)
    }

    @Test
    fun `the profile announces the personal space when the server offers it`() {
        val s = api.signUp()
        assertThat(api.get("/api/v1/me", s.accessToken).json("features.personalSpace").asBoolean()).isTrue()
    }
}
