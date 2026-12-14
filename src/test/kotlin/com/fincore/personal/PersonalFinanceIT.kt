package com.fincore.personal

import com.fincore.support.IntegrationTest
import com.fincore.support.Resp
import com.fincore.support.importCsv
import com.fincore.support.items
import com.fincore.support.orgWithAccounts
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import java.time.LocalDate
import java.util.UUID
import java.util.concurrent.Callable
import java.util.concurrent.Executors

/**
 * ADR-0025 financial rules: declared operations are edited with full history, imported ones never change and are
 * corrected without touching their source, transfers move balances without being income or expense, balances say
 * how they were obtained, and every total leaves excluded rows out. Synthetic data only.
 */
class PersonalFinanceIT : IntegrationTest() {
    private val today: LocalDate = LocalDate.now()

    private fun row(id: UUID): Map<String, Any?> = adminJdbc.sql(
        "SELECT amount_minor, description, booking_date, original_data::text AS orig, import_job_id, source_row_number FROM financial_transaction WHERE id = :i",
    ).param("i", id).query { rs, _ -> (1..6).associate { rs.metaData.getColumnLabel(it) to rs.getObject(it)?.toString() } }.single()

    private fun importOne(p: PersonalFixture, line: String): UUID {
        val ref = UUID.randomUUID().toString().take(8)
        assertThat(api.importCsv(p.asOrg(), p.bank, "Date;Libelle;Montant;Reference\n$line;R-$ref\n").status).isEqualTo(202)
        outbox.drain()
        val list = api.get("${p.path}/transactions?accountId=${p.bank}&reference=R-$ref", p.owner.accessToken)
        return UUID.fromString(list.json("items.0.id").asString())
    }

    private fun flows(p: PersonalFixture, currency: String = "XOF") =
        api.get("${p.path}/personal-overview?from=${today.minusDays(30)}&to=$today", p.owner.accessToken)
            .also { check(it.status == 200) { it.raw } }.json("byCurrency").items()
            .firstOrNull { it.get("currency").asString() == currency }

    @Test
    fun `a declared operation is recorded once per idempotency key and edited with its full history`() {
        val p = api.personal()
        val key = mapOf("Idempotency-Key" to "cash-${UUID.randomUUID()}")
        val first = api.declare(p, p.cash, -2_500, "Taxi moto", headers = key)
        val replay = api.declare(p, p.cash, -2_500, "Taxi moto", headers = key)
        assertThat(first.status).isEqualTo(201)
        assertThat(replay.status).isEqualTo(201)
        assertThat(replay.headers["Idempotent-Replayed"]).isEqualTo("true")
        assertThat(replay.text("id")).isEqualTo(first.text("id"))
        assertThat(api.get("${p.path}/transactions?accountId=${p.cash}", p.owner.accessToken).json("totalItems").asLong()).isEqualTo(1)
        assertThat(first.text("origin")).isEqualTo("MANUAL")
        assertThat(first.body!!.get("importJobId")?.isNull ?: true).isTrue()
        assertThat(first.text("currency")).isEqualTo("XOF")
        val id = first.id()

        val stale = ifMatch(first.version())
        val edited = api.patch("${p.path}/transactions/$id/declared", mapOf("amountMinor" to -3_000, "description" to "Taxi moto aller-retour", "reason" to "Oubli du retour"),
            p.owner.accessToken, ifMatch(first.version()))
        assertThat(edited.status).`as`(edited.raw).isEqualTo(200)
        assertThat(edited.json("amountMinor").asLong()).isEqualTo(-3_000)
        assertThat(edited.headers["ETag"]).isEqualTo("\"${edited.version()}\"")
        val conflict = api.patch("${p.path}/transactions/$id/declared", mapOf("amountMinor" to -1), p.owner.accessToken, stale)
        assertThat(conflict.status to conflict.code).isEqualTo(409 to "CONCURRENT_MODIFICATION")

        val detail = api.get("${p.path}/transactions/$id", p.owner.accessToken)
        val changes = detail.json("changes").items().associate { it.get("field").asString() to (it.get("oldValue").asString() to it.get("newValue").asString()) }
        assertThat(changes).containsEntry("amountMinor", "-2500" to "-3000").containsEntry("description", "Taxi moto" to "Taxi moto aller-retour")
        assertThat(detail.json("changes").items()).allMatch { it.get("reason").asString() == "Oubli du retour" && it.get("actorUserId").asString() == p.owner.userId.toString() }
        assertThat(detail.json("originalData.amountMinor").asLong()).`as`("the first declaration is kept").isEqualTo(-2_500)

        val invalid = listOf(
            api.declare(p, p.cash, 0),
            api.declare(p, p.cash, -1, date = today.plusDays(5)),
            api.declare(p, p.cash, -1, description = "   "),
            api.declare(p, p.cash, -(DECLARED_MAX + 1)),
        )
        assertThat(invalid.map { it.status }).allMatch { it == 422 }
        val stranger = api.personal()
        assertThat(api.declare(p, stranger.cash, -1).status).`as`("another space's account").isEqualTo(404)
    }

    @Test
    fun `imported operations never change, and are corrected or excluded without touching their source`() {
        val p = api.personal()
        val imported = importOne(p, "${today.minusDays(3).let { "%02d/%02d/%d".format(it.dayOfMonth, it.monthValue, it.year) }};Achat boutique;-15 000")
        val source = row(imported)
        val t = p.owner.accessToken
        val view = api.get("${p.path}/transactions/$imported", t).json("transaction")
        val v0 = view.get("version").asLong()

        assertThat(api.patch("${p.path}/transactions/$imported/declared", mapOf("amountMinor" to -1_500), t, ifMatch(v0)).code).isEqualTo("IMPORTED_IS_IMMUTABLE")
        assertThatThrownBy { adminJdbc.sql("UPDATE financial_transaction SET amount_minor = -1500 WHERE id = :i").param("i", imported).update() }
            .hasStackTraceContaining("imported transaction facts are immutable")
        assertThat(flows(p)!!.get("expensesMinor").asLong()).isEqualTo(15_000)

        // Correction: the statement said 15 000, the real purchase was 1 500.
        val correction = api.post("${p.path}/transactions/$imported/corrections",
            mapOf("bookingDate" to today.minusDays(3).toString(), "amountMinor" to -1_500, "description" to "Achat boutique (montant réel)", "reason" to "Erreur de saisie de la banque"),
            t, ifMatch(v0))
        assertThat(correction.status).`as`(correction.raw).isEqualTo(201)
        assertThat(correction.text("origin")).isEqualTo("MANUAL")
        assertThat(correction.text("correctsTransactionId")).isEqualTo(imported.toString())
        assertThat(row(imported)).`as`("source row untouched").isEqualTo(source)
        val corrected = api.get("${p.path}/transactions/$imported", t).json("transaction")
        assertThat(corrected.get("excluded").asBoolean()).isTrue()
        assertThat(corrected.get("correctedByTransactionId").asString()).isEqualTo(correction.text("id"))
        assertThat(flows(p)!!.get("expensesMinor").asLong()).isEqualTo(1_500)
        assertThat(api.get("${p.path}/transactions/summary", t).json("byCurrency.0.debitsMinor").asLong()).isEqualTo(-1_500)
        assertThat(api.get("${p.path}/transactions?excluded=true", t).json("totalItems").asLong()).isEqualTo(1)

        // Nothing can count the same money twice.
        val cv = corrected.get("version").asLong()
        assertThat(api.call("DELETE", "${p.path}/transactions/$imported/exclusion", null, t, ifMatch(cv)).code).isEqualTo("HAS_ACTIVE_CORRECTION")
        assertThat(api.post("${p.path}/transactions/$imported/corrections",
            mapOf("bookingDate" to today.toString(), "amountMinor" to -1, "description" to "x", "reason" to "Encore"), t, ifMatch(cv)).code).isEqualTo("EXCLUDED")
        val excludedCorrection = api.call("PUT", "${p.path}/transactions/${correction.id()}/exclusion", mapOf("reason" to "Finalement la banque avait raison"), t, ifMatch(correction.version()))
        assertThat(excludedCorrection.status).isEqualTo(200)
        assertThat(flows(p)?.get("expensesMinor")?.asLong() ?: 0).isZero()
        val back = api.call("DELETE", "${p.path}/transactions/$imported/exclusion", mapOf("reason" to "Montant confirmé"), t, ifMatch(cv))
        assertThat(back.status).`as`(back.raw).isEqualTo(200)
        assertThat(api.call("DELETE", "${p.path}/transactions/${correction.id()}/exclusion", null, t, ifMatch(excludedCorrection.version())).code)
            .isEqualTo("CORRECTED_ROW_INCLUDED")
        assertThat(flows(p)!!.get("expensesMinor").asLong()).isEqualTo(15_000)
        assertThat(row(imported)).isEqualTo(source)

        // The database itself refuses to count a row and its active correction together, and corrections of anything
        // but an excluded imported row of the same account.
        val second = api.post("${p.path}/transactions/$imported/corrections",
            mapOf("bookingDate" to today.minusDays(3).toString(), "amountMinor" to -1_400, "description" to "Achat boutique", "reason" to "Seconde lecture du ticket"),
            t, ifMatch(api.get("${p.path}/transactions/$imported", t).json("transaction.version").asLong()))
        assertThat(second.status).`as`(second.raw).isEqualTo(201)
        assertThatThrownBy {
            adminJdbc.sql("UPDATE financial_transaction SET excluded_at = NULL, exclusion_reason = NULL WHERE id = :i").param("i", imported).update()
        }.hasStackTraceContaining("cannot count while its correction does")
        val plain = importOne(p, "${today.minusDays(2).let { "%02d/%02d/%d".format(it.dayOfMonth, it.monthValue, it.year) }};Autre achat;-2 000")
        assertThatThrownBy {
            adminJdbc.sql(
                """INSERT INTO financial_transaction (id, organization_id, account_id, origin, recorded_by, booking_date, amount_minor, currency, description,
                          dedup_fingerprint, original_data, corrects_transaction_id) VALUES (:id, :o, :a, 'MANUAL', :u, current_date, -1, 'XOF', 'x', repeat('b', 64), '{}', :c)""",
            ).param("id", UUID.randomUUID()).param("o", p.spaceId).param("a", p.bank).param("u", p.owner.userId).param("c", plain).update()
        }.hasStackTraceContaining("replaces an excluded imported transaction")
        assertThat(flows(p)!!.get("expensesMinor").asLong()).isEqualTo(1_400 + 2_000)

        val history = api.get("${p.path}/transactions/$imported", t).json("changes").items().map { "${it.get("field").asString()}:${it.get("newValue").asString()}" }
        assertThat(history).containsExactly("excluded:true", "excluded:false", "excluded:true")
        assertThat(api.call("PUT", "${p.path}/transactions/$imported/exclusion", mapOf("reason" to "x"), t, ifMatch(back.version())).status).`as`("reason too short").isEqualTo(422)
    }

    @Test
    fun `companies keep the registry rules, no exclusion, no declared rows, no transfers, no declarations`() {
        val fx = api.orgWithAccounts()
        api.importCsv(fx, fx.bankAccountId, "Date;Libelle;Montant;Reference\n02/11/2026;Client;100 000;E-${UUID.randomUUID().toString().take(8)}\n").also { assertThat(it.status).isEqualTo(202) }
        outbox.drain()
        val tx = UUID.fromString(api.get("/api/v1/organizations/${fx.orgId}/transactions", fx.owner.accessToken).json("items.0.id").asString())
        assertThat(api.call("PUT", "/api/v1/organizations/${fx.orgId}/transactions/$tx/exclusion", mapOf("reason" to "Pas d'exclusion"), fx.owner.accessToken, ifMatch(0)).code)
            .isEqualTo("NOT_AVAILABLE_FOR_SPACE_KIND")
        assertThatThrownBy {
            adminJdbc.sql("UPDATE financial_transaction SET excluded_at = now(), exclusion_reason = 'x' WHERE id = :i").param("i", tx).update()
        }.hasStackTraceContaining("exclusion exists in personal spaces only")
        assertThatThrownBy {
            adminJdbc.sql(
                """INSERT INTO financial_transaction (id, organization_id, account_id, origin, recorded_by, booking_date, amount_minor, currency, description,
                          dedup_fingerprint, original_data) VALUES (:id, :o, :a, 'MANUAL', :u, current_date, 100, 'XOF', 'x', repeat('a', 64), '{}')""",
            ).param("id", UUID.randomUUID()).param("o", fx.orgId).param("a", fx.bankAccountId).param("u", fx.owner.userId).update()
        }.hasStackTraceContaining("manual transactions exist in personal spaces only")
        assertThatThrownBy {
            adminJdbc.sql("INSERT INTO balance_declaration (id, organization_id, account_id, balance_minor, currency, as_of_date, declared_by) VALUES (:id, :o, :a, 1, 'XOF', current_date, :u)")
                .param("id", UUID.randomUUID()).param("o", fx.orgId).param("a", fx.bankAccountId).param("u", fx.owner.userId).update()
        }.hasStackTraceContaining("personal spaces only")
        assertThatThrownBy { adminJdbc.sql("DELETE FROM financial_transaction WHERE id = :i").param("i", tx).update() }.hasStackTraceContaining("cannot be deleted")
    }

    @Test
    fun `transfers move balances but are neither income nor expense, and a same-currency fee is an expense`() {
        val p = api.personal(bankCurrency = "EUR")
        val t = p.owner.accessToken
        api.post("${p.path}/accounts/${p.cash}/balance-declarations", mapOf("balanceMinor" to 10_000, "asOfDate" to today.minusDays(5).toString(), "note" to "Compté ce soir"), t)
            .also { assertThat(it.status).isEqualTo(201) }
        assertThat(api.declare(p, p.momo, 250_000, "Salaire", date = today.minusDays(4)).status).isEqualTo(201)
        assertThat(api.declare(p, p.cash, -30_000, "Marché", date = today.minusDays(2)).status).isEqualTo(201)
        val transfer = api.post("${p.path}/transfers", mapOf("fromAccountId" to p.momo, "toAccountId" to p.cash, "amountMinor" to 50_000,
            "receivedAmountMinor" to 49_500, "bookingDate" to today.minusDays(1).toString(), "description" to "Retrait au kiosque"), t)
        assertThat(transfer.status).`as`(transfer.raw).isEqualTo(201)
        assertThat(transfer.json("feeMinor").asLong()).isEqualTo(500)
        assertThat(transfer.json("outgoing.transferId").asString()).isEqualTo(transfer.text("id"))

        // Editing a leg can never turn the fee into a gain.
        val inLeg = transfer.json("incoming")
        assertThat(api.patch("${p.path}/transactions/${inLeg.get("id").asString()}/declared", mapOf("amountMinor" to 50_001, "reason" to "Erreur"), t,
            ifMatch(inLeg.get("version").asLong())).code).isEqualTo("TRANSFER_AMOUNT_MISMATCH")
        assertThatThrownBy {
            adminJdbc.sql("UPDATE financial_transaction SET amount_minor = 60000 WHERE id = :i").param("i", UUID.fromString(inLeg.get("id").asString())).update()
        }.hasStackTraceContaining("more cannot arrive than left")

        val xof = flows(p)!!
        assertThat(xof.get("incomeMinor").asLong()).isEqualTo(250_000)
        assertThat(xof.get("expensesMinor").asLong()).isEqualTo(30_000)
        assertThat(xof.get("transferFeesMinor").asLong()).isEqualTo(500)
        assertThat(xof.get("netMinor").asLong()).isEqualTo(219_500)
        assertThat(xof.get("transfers").asLong()).isEqualTo(1)

        val balances = api.get("${p.path}/balances", t)
        val byAccount = balances.json("accounts").items().associateBy { it.get("accountId").asString() }
        val cash = byAccount[p.cash.toString()]!!
        assertThat(cash.get("basis").asString()).isEqualTo("DECLARED_PLUS_FLOWS")
        assertThat(cash.get("estimatedBalanceMinor").asLong()).isEqualTo(10_000 - 30_000 + 49_500)
        val momo = byAccount[p.momo.toString()]!!
        assertThat(momo.get("basis").asString()).isEqualTo("NONE")
        assertThat(momo.has("estimatedBalanceMinor")).isFalse()
        assertThat(momo.get("flowsSinceMinor").asLong()).isEqualTo(200_000)
        val xofTotal = balances.json("totals").items().single { it.get("currency").asString() == "XOF" }
        assertThat(xofTotal.get("estimatedBalanceMinor").asLong()).isEqualTo(29_500)
        assertThat(xofTotal.get("accountsWithoutBalance").asInt()).isEqualTo(1)
        assertThat(balances.text("nature")).isEqualTo("ESTIMATED_FROM_DECLARATIONS_NOT_A_VERIFIED_BALANCE")

        // Across currencies: the received amount is required, no rate is invented and no fee is computed.
        val noRate = api.post("${p.path}/transfers", mapOf("fromAccountId" to p.momo, "toAccountId" to p.bank, "amountMinor" to 65_596, "bookingDate" to today.toString()), t)
        assertThat(noRate.status to noRate.code).isEqualTo(422 to "RECEIVED_AMOUNT_REQUIRED")
        val fx = api.post("${p.path}/transfers", mapOf("fromAccountId" to p.momo, "toAccountId" to p.bank, "amountMinor" to 65_596, "receivedAmountMinor" to 10_000,
            "bookingDate" to today.toString()), t)
        assertThat(fx.status).isEqualTo(201)
        assertThat(fx.body!!.get("feeMinor")?.isNull ?: true).isTrue()
        assertThat(flows(p)!!.get("expensesMinor").asLong()).isEqualTo(30_000)
        assertThat(flows(p, "EUR")?.get("incomeMinor")?.asLong() ?: 0).isZero()

        val rejected = listOf(
            api.post("${p.path}/transfers", mapOf("fromAccountId" to p.cash, "toAccountId" to p.cash, "amountMinor" to 1, "bookingDate" to today.toString()), t),
            api.post("${p.path}/transfers", mapOf("fromAccountId" to p.cash, "toAccountId" to p.momo, "amountMinor" to 100, "receivedAmountMinor" to 101, "bookingDate" to today.toString()), t),
            api.post("${p.path}/transfers", mapOf("fromAccountId" to p.cash, "toAccountId" to p.momo, "amountMinor" to -100, "bookingDate" to today.toString()), t),
        )
        assertThat(rejected.map { "${it.status} ${it.code}" }).containsExactly("422 SAME_ACCOUNT", "422 TRANSFER_AMOUNT_MISMATCH", "422 INVALID_AMOUNT")
    }

    @Test
    fun `existing operations are linked as a transfer, protected while linked, and count again once unlinked`() {
        val p = api.personal()
        val t = p.owner.accessToken
        val out = api.declare(p, p.momo, -20_000, "Envoi vers espèces").id()
        val inc = api.declare(p, p.cash, 20_000, "Reçu du portefeuille").id()
        val other = api.declare(p, p.bank, 20_000, "Autre crédit").id()
        assertThat(flows(p)!!.get("incomeMinor").asLong()).isEqualTo(40_000)

        // Two requests race to use the same debit: one transfer wins, the other is refused.
        val pool = Executors.newFixedThreadPool(2)
        val race = try {
            pool.invokeAll(listOf(inc, other).map { credit ->
                Callable { api.post("${p.path}/transfers/links", mapOf("outgoingTransactionId" to out, "incomingTransactionId" to credit), t) }
            }).map { it.get() }
        } finally { pool.shutdown() }
        assertThat(race.map { it.status }.sorted()).containsExactly(201, 409)
        val linked = race.single { it.status == 201 }
        val linkedCredit = UUID.fromString(linked.text("incoming.id"))
        assertThat(flows(p)!!.get("incomeMinor").asLong()).isEqualTo(20_000)
        assertThat(flows(p)!!.get("expensesMinor").asLong()).isZero()

        val leg = api.get("${p.path}/transactions/$out", t).json("transaction")
        assertThat(api.call("PUT", "${p.path}/transactions/$out/exclusion", mapOf("reason" to "Doublon"), t, ifMatch(leg.get("version").asLong())).code).isEqualTo("TRANSFER_LEG")
        assertThat(api.patch("${p.path}/transactions/$out/declared", mapOf("amountMinor" to 20_000, "reason" to "Sens"), t, ifMatch(leg.get("version").asLong())).code)
            .isEqualTo("TRANSFER_LEG_DIRECTION")
        assertThatThrownBy { adminJdbc.sql("UPDATE financial_transaction SET amount_minor = 20000 WHERE id = :i").param("i", out).update() }
            .hasStackTraceContaining("transfer leg cannot be excluded or change direction")
        assertThat(api.post("${p.path}/transfers/links", mapOf("outgoingTransactionId" to out, "incomingTransactionId" to other), t).code).isEqualTo("ALREADY_LINKED")
        assertThat(api.post("${p.path}/transfers/links", mapOf("outgoingTransactionId" to linkedCredit, "incomingTransactionId" to out), t).code).isEqualTo("TRANSFER_DIRECTION")
        assertThatThrownBy {
            adminJdbc.sql("INSERT INTO transfer (id, organization_id, outgoing_transaction_id, incoming_transaction_id, created_by) VALUES (:id, :o, :a, :b, :u)")
                .param("id", UUID.randomUUID()).param("o", p.spaceId).param("a", linkedCredit).param("b", other).param("u", p.owner.userId).update()
        }.hasStackTraceContaining("debit to a credit")

        assertThat(api.get("${p.path}/transfers", t).body!!.size()).isEqualTo(1)
        assertThat(api.delete("${p.path}/transfers/${linked.text("id")}", t).status).isEqualTo(204)
        assertThat(flows(p)!!.get("incomeMinor").asLong()).isEqualTo(40_000)
        assertThat(flows(p)!!.get("expensesMinor").asLong()).isEqualTo(20_000)
        assertThat(api.delete("${p.path}/transfers/${linked.text("id")}", t).status).isEqualTo(404)
    }

    @Test
    fun `balance declarations are append-only, a wrong one is withdrawn and the estimate falls back`() {
        val p = api.personal()
        val t = p.owner.accessToken
        val older = api.post("${p.path}/accounts/${p.cash}/balance-declarations", mapOf("balanceMinor" to 5_000, "asOfDate" to today.minusDays(10).toString()), t)
        val wrong = api.post("${p.path}/accounts/${p.cash}/balance-declarations", mapOf("balanceMinor" to 900_000, "asOfDate" to today.minusDays(2).toString()), t)
        assertThat(api.declare(p, p.cash, -1_000, "Pain", date = today.minusDays(5)).status).isEqualTo(201)
        fun cash(): Resp = api.get("${p.path}/balances", t)
        assertThat(cash().json("accounts").items().single { it.get("accountId").asString() == p.cash.toString() }.get("estimatedBalanceMinor").asLong()).isEqualTo(900_000)

        val withdrawn = api.post("${p.path}/balance-declarations/${wrong.text("id")}/withdrawal", null, t)
        assertThat(withdrawn.status).isEqualTo(200)
        assertThat(withdrawn.json("withdrawn").asBoolean()).isTrue()
        assertThat(api.post("${p.path}/balance-declarations/${wrong.text("id")}/withdrawal", null, t).code).isEqualTo("ALREADY_WITHDRAWN")
        val estimate = cash().json("accounts").items().single { it.get("accountId").asString() == p.cash.toString() }
        assertThat(estimate.get("declarationId").asString()).isEqualTo(older.text("id"))
        assertThat(estimate.get("estimatedBalanceMinor").asLong()).isEqualTo(4_000)
        assertThat(api.get("${p.path}/balance-declarations?accountId=${p.cash}", t).body!!.size()).isEqualTo(2)

        assertThatThrownBy { adminJdbc.sql("UPDATE balance_declaration SET balance_minor = 1 WHERE id = :i").param("i", UUID.fromString(older.text("id"))).update() }
            .hasStackTraceContaining("can only be withdrawn")
        assertThatThrownBy { adminJdbc.sql("DELETE FROM balance_declaration WHERE id = :i").param("i", UUID.fromString(older.text("id"))).update() }
            .hasStackTraceContaining("append-only")
        assertThat(api.post("${p.path}/accounts/${p.cash}/balance-declarations", mapOf("balanceMinor" to 1, "asOfDate" to today.plusDays(2).toString()), t).status).isEqualTo(422)
    }

    @Test
    fun `concurrent edits of one declared operation, exactly one wins`() {
        val p = api.personal()
        val op = api.declare(p, p.cash, -1_000, "Crédit téléphone")
        val pool = Executors.newFixedThreadPool(4)
        val results = try {
            pool.invokeAll((1..4).map { i ->
                Callable { api.patch("${p.path}/transactions/${op.id()}/declared", mapOf("amountMinor" to -1_000 - i), p.owner.accessToken, ifMatch(op.version())) }
            }).map { it.get() }
        } finally { pool.shutdown() }
        assertThat(results.count { it.status == 200 }).isEqualTo(1)
        assertThat(results.filter { it.status != 200 }.map { it.code }).allMatch { it == "CONCURRENT_MODIFICATION" }
        assertThat(adminJdbc.sql("SELECT count(*) FROM transaction_change WHERE transaction_id = :i").param("i", op.id()).query(Long::class.java).single()).isEqualTo(1)
    }

    @Test
    fun `sums of imported lines beyond 2^53 are written as exact JSON integers`() {
        // Each imported line is capped at 2^53 - 1 (Money.MAX_EXACT_MINOR); a balance or a total is a sum, so it is not.
        // The web reads such sums losslessly (frontend lib/api/lossless-json.ts); this pins what the backend sends it.
        val p = api.personal()
        val t = p.owner.accessToken
        assertThat(api.post("${p.path}/accounts/${p.bank}/balance-declarations", mapOf("balanceMinor" to 1, "asOfDate" to today.minusDays(10).toString()), t).status)
            .isIn(200, 201)
        val day = today.minusDays(2).let { "%02d/%02d/%d".format(it.dayOfMonth, it.monthValue, it.year) }
        val first = importOne(p, "$day;Vente terrain A;9007199254740991")
        importOne(p, "$day;Vente terrain B;9 007 199 254 740 991")
        assertThat(row(first)["amount_minor"]).isEqualTo("9007199254740991")

        // 1 + 2 x (2^53 - 1) = 18 014 398 509 481 983: odd and above 2^53, so no IEEE double holds it.
        val raw = api.get("${p.path}/balances", t).also { assertThat(it.status).isEqualTo(200) }.raw
        assertThat(raw).contains("\"flowsSinceMinor\":18014398509481982", "\"estimatedBalanceMinor\":18014398509481983")
        assertThat(raw).`as`("never the rounded double").doesNotContain("18014398509481984", "E16")
        val overview = api.get("${p.path}/personal-overview?from=${today.minusDays(30)}&to=$today", t).raw
        assertThat(overview).contains("\"incomeMinor\":18014398509481982")

        // One line above 2^53 - 1 is refused by the import, never stored rounded.
        val ref = UUID.randomUUID().toString().take(8)
        api.importCsv(p.asOrg(), p.bank, "Date;Libelle;Montant;Reference\n$day;Trop grand;9007199254740992;R-$ref\n", allowPartial = true)
        outbox.drain()
        assertThat(api.get("${p.path}/transactions?accountId=${p.bank}&reference=R-$ref", t).json("items").size()).isZero()
    }

    private companion object {
        const val DECLARED_MAX = 1_000_000_000_000_000L
    }
}
