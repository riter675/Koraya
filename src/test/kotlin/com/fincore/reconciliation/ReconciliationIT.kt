package com.fincore.reconciliation

import com.fincore.support.IntegrationTest
import com.fincore.support.OrgFixture
import com.fincore.support.Resp
import com.fincore.support.importCsv
import com.fincore.support.items
import com.fincore.support.orgWithAccounts
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.util.UUID
import java.util.concurrent.Callable
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors

class ReconciliationIT : IntegrationTest() {

    private val statementCsv = """
        Date;Libelle;Montant;Reference
        02/11/2026;Paiement client Kofi;150 000;INV-001
        03/11/2026;Achat fournitures bureau;-25 000;
        05/11/2026;Virement SOTRACO;80 000;
        06/11/2026;Client Ama;99 999;INV-009
        07/11/2026;Frais divers;-12 000;
        10/11/2026;Encaissement A;50 000;
        10/11/2026;Encaissement B;50 000;
    """.trimIndent()

    private val booksCsv = """
        Date;Libelle;Montant;Reference
        01/11/2026;Facture Kofi;150 000;INV-001
        04/11/2026;Fournitures bureau;-25 000;
        08/11/2026;Virement SOTRACO transport;79 800;
        06/11/2026;Client Ama;100 000;INV-009
        10/11/2026;Encaissement;50 000;
        15/11/2026;Loyer;-7 000;
    """.trimIndent()

    private fun setup(): OrgFixture {
        val fx = api.orgWithAccounts()
        check(api.importCsv(fx, fx.bankAccountId, statementCsv).status == 202)
        check(api.importCsv(fx, fx.booksAccountId, booksCsv, fileName = "grand-livre.csv").status == 202)
        outbox.drain()
        return fx
    }

    private fun base(fx: OrgFixture) = "/api/v1/organizations/${fx.orgId}/reconciliation"

    private fun run(fx: OrgFixture, token: String = fx.owner.accessToken): Resp = api.post("${base(fx)}/automatic",
        mapOf("statementAccountId" to fx.bankAccountId, "bookAccountId" to fx.booksAccountId, "from" to "2026-11-01", "to" to "2026-11-30"), token)

    private fun txId(fx: OrgFixture, accountId: UUID, description: String): UUID =
        jdbc.sql("SELECT id FROM financial_transaction WHERE account_id = :a AND description = :d").param("a", accountId).param("d", description)
            .query(UUID::class.java).single()!!

    private fun matchesOf(fx: OrgFixture, tx: UUID) =
        api.get("${base(fx)}/matches?transactionId=$tx", fx.owner.accessToken).json("items").items()

    @Test
    fun `automatic run applies the three levels and never auto-confirms uncertain matches`() {
        val fx = setup()
        val r = run(fx)
        assertThat(r.status).isEqualTo(200)
        assertThat(r.json("stats").get("autoConfirmed").asInt()).isEqualTo(1)

        val s1 = txId(fx, fx.bankAccountId, "Paiement client Kofi")
        assertThat(matchesOf(fx, s1).single().let { it.get("level").asString() to it.get("status").asString() }).isEqualTo("EXACT" to "CONFIRMED")

        val s2 = matchesOf(fx, txId(fx, fx.bankAccountId, "Achat fournitures bureau")).single()
        assertThat(s2.get("level").asString()).isEqualTo("STRONG")
        assertThat(s2.get("status").asString()).isEqualTo("PROPOSED")

        val s3 = matchesOf(fx, txId(fx, fx.bankAccountId, "Virement SOTRACO")).single()
        assertThat(s3.get("level").asString()).isEqualTo("APPROXIMATE")
        assertThat(s3.get("status").asString()).isEqualTo("PROPOSED")
        assertThat(s3.get("confidence").asInt()).isLessThan(80)
        assertThat(s3.get("amountDifferenceMinor").asLong()).isEqualTo(200)

        val ex = api.get("${base(fx)}/exceptions?status=OPEN", fx.owner.accessToken).json("items").items()
        val byType = ex.groupBy({ it.get("type").asString() }, { UUID.fromString(it.get("transactionId").asString()) })
        assertThat(byType["AMOUNT_MISMATCH"]).containsExactly(txId(fx, fx.bankAccountId, "Client Ama"))
        assertThat(byType["MISSING_IN_BOOKS"]).containsExactly(txId(fx, fx.bankAccountId, "Frais divers"))
        assertThat(byType["MISSING_IN_STATEMENT"]).containsExactly(txId(fx, fx.booksAccountId, "Loyer"))
        assertThat(byType["MULTIPLE_CANDIDATES"]).containsExactlyInAnyOrder(
            txId(fx, fx.bankAccountId, "Encaissement A"), txId(fx, fx.bankAccountId, "Encaissement B"))

        val reconciled = api.get("/api/v1/organizations/${fx.orgId}/transactions?reconciliation=RECONCILED", fx.owner.accessToken)
        assertThat(reconciled.json("totalItems").asLong()).isEqualTo(2)
    }

    @Test
    fun `repeated runs are idempotent`() {
        val fx = setup()
        run(fx)
        fun counts() = jdbc.sql("SELECT count(*) FROM reconciliation_match WHERE organization_id = :o").param("o", fx.orgId).query(Long::class.java).single() to
            jdbc.sql("SELECT count(*) FROM reconciliation_exception WHERE organization_id = :o").param("o", fx.orgId).query(Long::class.java).single()
        val before = counts()
        val again = run(fx)
        assertThat(again.json("stats").get("autoConfirmed").asInt()).isZero()
        assertThat(again.json("stats").get("proposed").asInt()).isZero()
        assertThat(again.json("stats").get("newExceptions").asInt()).isZero()
        assertThat(counts()).isEqualTo(before)
    }

    @Test
    fun `concurrent approvals of competing proposals confirm at most one`() {
        val fx = setup()
        run(fx)
        val book = txId(fx, fx.booksAccountId, "Encaissement")
        val competing = matchesOf(fx, book).filter { it.get("status").asString() == "PROPOSED" }.map { it.get("id").asString() }
        assertThat(competing).hasSize(2)
        val pool = Executors.newFixedThreadPool(2)
        val start = CountDownLatch(1)
        val futures = competing.map { id -> pool.submit(Callable { start.await(); api.post("${base(fx)}/matches/$id/approve", null, fx.owner.accessToken) }) }
        start.countDown()
        val results = futures.map { it.get() }
        pool.shutdown()
        assertThat(results.map { it.status }.sorted()).isEqualTo(listOf(200, 409))
        val confirmed = jdbc.sql("SELECT count(*) FROM reconciliation_match WHERE book_transaction_id = :b AND status = 'CONFIRMED'")
            .param("b", book).query(Long::class.java).single()
        assertThat(confirmed).isEqualTo(1)
    }

    @Test
    fun `approval, double approval, reversal with justification and history`() {
        val fx = setup()
        run(fx)
        val s2 = txId(fx, fx.bankAccountId, "Achat fournitures bureau")
        val matchId = matchesOf(fx, s2).single().get("id").asString()
        val ok = api.post("${base(fx)}/matches/$matchId/approve", null, fx.owner.accessToken)
        assertThat(ok.text("status")).isEqualTo("CONFIRMED")
        assertThat(ok.text("decidedBy")).isEqualTo(fx.owner.userId.toString())
        assertThat(api.post("${base(fx)}/matches/$matchId/approve", null, fx.owner.accessToken).code).isEqualTo("INVALID_MATCH_STATE")

        assertThat(api.post("${base(fx)}/matches/$matchId/reverse", mapOf("reason" to "short"), fx.owner.accessToken).code).isEqualTo("REASON_REQUIRED")
        val rev = api.post("${base(fx)}/matches/$matchId/reverse", mapOf("reason" to "Erreur de rapprochement, mauvaise facture"), fx.owner.accessToken)
        assertThat(rev.text("status")).isEqualTo("REVERSED")
        assertThat(rev.text("reversalReason")).isEqualTo("Erreur de rapprochement, mauvaise facture")
        val tx = api.get("/api/v1/organizations/${fx.orgId}/transactions/$s2", fx.owner.accessToken)
        assertThat(tx.json("transaction").get("reconciled").asBoolean()).isFalse()
        // the reversed association stays in history, and the item can be matched again
        assertThat(matchesOf(fx, s2).map { it.get("status").asString() }).contains("REVERSED")
        val actions = jdbc.sql("SELECT action FROM audit_event WHERE object_id = :id ORDER BY occurred_at").param("id", matchId).query(String::class.java).list()
        assertThat(actions).containsExactly("reconciliation.match.approved", "reconciliation.match.reversed")
    }

    @Test
    fun `manual matching enforces sides, currency and four-eyes on discrepancies`() {
        val fx = setup()
        val t = fx.owner.accessToken
        val stmt = txId(fx, fx.bankAccountId, "Client Ama")
        val book = txId(fx, fx.booksAccountId, "Client Ama")
        val wrongSides = api.post("${base(fx)}/matches", mapOf("statementTransactionId" to book, "bookTransactionId" to stmt), t)
        assertThat(wrongSides.code).isEqualTo("INVALID_MATCH_SIDE")
        val m = api.post("${base(fx)}/matches", mapOf("statementTransactionId" to stmt, "bookTransactionId" to book, "note" to "Ecart d'arrondi client"), t,
            mapOf("Idempotency-Key" to "manual-${UUID.randomUUID()}"))
        assertThat(m.status).isEqualTo(201)
        assertThat(m.json("amountDifferenceMinor").asLong()).isEqualTo(-1)
        val self = api.post("${base(fx)}/matches/${m.text("id")}/approve", null, t)
        assertThat(self.status).isEqualTo(403)
        assertThat(self.code).isEqualTo("FOUR_EYES_REQUIRED")
        val fm = api.signUp()
        api.addMember(fx.owner, fx.orgId, fm, "FINANCE_MANAGER")
        assertThat(api.post("${base(fx)}/matches/${m.text("id")}/approve", null, fm.accessToken).text("status")).isEqualTo("CONFIRMED")
    }

    @Test
    fun `unauthorized roles and other tenants cannot reconcile`() {
        val fx = setup()
        run(fx)
        val s2 = txId(fx, fx.bankAccountId, "Achat fournitures bureau")
        val matchId = matchesOf(fx, s2).single().get("id").asString()
        val accountant = api.signUp()
        api.addMember(fx.owner, fx.orgId, accountant, "ACCOUNTANT")
        assertThat(api.post("${base(fx)}/matches/$matchId/approve", null, accountant.accessToken).status).isEqualTo(403)
        val viewer = api.signUp()
        api.addMember(fx.owner, fx.orgId, viewer, "VIEWER")
        assertThat(run(fx, viewer.accessToken).status).isEqualTo(403)
        assertThat(api.get("${base(fx)}/matches", viewer.accessToken).status).isEqualTo(200)
        val other = api.orgWithAccounts()
        assertThat(api.post("/api/v1/organizations/${other.orgId}/reconciliation/matches/$matchId/approve", null, other.owner.accessToken).status).isEqualTo(404)
        assertThat(api.post("${base(fx)}/matches/$matchId/approve", null, other.owner.accessToken).status).isEqualTo(404)
        val crossRun = api.post("/api/v1/organizations/${other.orgId}/reconciliation/automatic",
            mapOf("statementAccountId" to fx.bankAccountId, "bookAccountId" to fx.booksAccountId, "from" to "2026-11-01", "to" to "2026-11-30"), other.owner.accessToken)
        assertThat(crossRun.status).isEqualTo(404)
    }

    @Test
    fun `rejected proposals are not proposed again`() {
        val fx = setup()
        run(fx)
        val s3 = txId(fx, fx.bankAccountId, "Virement SOTRACO")
        val id = matchesOf(fx, s3).single().get("id").asString()
        assertThat(api.post("${base(fx)}/matches/$id/reject", mapOf("reason" to "Pas la meme operation"), fx.owner.accessToken).text("status")).isEqualTo("REJECTED")
        run(fx)
        assertThat(matchesOf(fx, s3).map { it.get("status").asString() }).containsExactly("REJECTED")
    }
}
