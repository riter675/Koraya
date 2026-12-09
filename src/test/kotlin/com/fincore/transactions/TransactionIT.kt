package com.fincore.transactions

import com.fincore.support.IntegrationTest
import com.fincore.support.OrgFixture
import com.fincore.support.importCsv
import com.fincore.support.items
import com.fincore.support.orgWithAccounts
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import org.springframework.dao.DataAccessException

class TransactionIT : IntegrationTest() {

    private val csv = """
        Date;Libelle;Montant;Reference
        02/11/2026;Paiement client Kofi;150 000;INV-001
        03/11/2026;Achat fournitures bureau;-25 000;
        05/11/2026;=HYPERLINK("http://evil");-1 000;
        20/11/2026;Virement SOTRACO;80 000;VIR-77
    """.trimIndent()

    private fun seeded(): OrgFixture {
        val fx = api.orgWithAccounts()
        check(api.importCsv(fx, fx.bankAccountId, csv).status == 202)
        outbox.drain()
        return fx
    }

    private fun base(fx: OrgFixture) = "/api/v1/organizations/${fx.orgId}"

    @Test
    fun `list supports filters and bounded pagination`() {
        val fx = seeded()
        val t = fx.owner.accessToken
        assertThat(api.get("${base(fx)}/transactions", t).json("totalItems").asLong()).isEqualTo(4)
        assertThat(api.get("${base(fx)}/transactions?direction=CREDIT", t).json("totalItems").asLong()).isEqualTo(2)
        assertThat(api.get("${base(fx)}/transactions?from=2026-11-03&to=2026-11-10", t).json("totalItems").asLong()).isEqualTo(2)
        assertThat(api.get("${base(fx)}/transactions?q=sotraco", t).json("items.0.externalRef").asString()).isEqualTo("VIR-77")
        assertThat(api.get("${base(fx)}/transactions?q=%25", t).json("totalItems").asLong()).isZero() // '%' is a literal, not a wildcard
        assertThat(api.get("${base(fx)}/transactions?minAmount=100000", t).json("totalItems").asLong()).isEqualTo(1)
        assertThat(api.get("${base(fx)}/transactions?reference=INV-001", t).json("totalItems").asLong()).isEqualTo(1)
        val page = api.get("${base(fx)}/transactions?size=2&page=1", t)
        assertThat(page.json("items").size()).isEqualTo(2)
        assertThat(page.json("totalPages").asInt()).isEqualTo(2)
        assertThat(api.get("${base(fx)}/transactions?size=201", t).status).isEqualTo(422)
        assertThat(api.get("${base(fx)}/transactions?from=2026-12-01&to=2026-11-01", t).status).isEqualTo(422)
        assertThat(api.get("${base(fx)}/transactions?currency=ZZZ", t).code).isEqualTo("INVALID_CURRENCY")
    }

    @Test
    fun `categorization is versioned, recorded in history and audited`() {
        val fx = seeded()
        val t = fx.owner.accessToken
        val cat = api.post("${base(fx)}/categories", mapOf("name" to "Ventes", "kind" to "INCOME"), t)
        assertThat(cat.status).isEqualTo(201)
        assertThat(api.post("${base(fx)}/categories", mapOf("name" to "ventes", "kind" to "INCOME"), t).code).isEqualTo("DUPLICATE_NAME")
        val tx = api.get("${base(fx)}/transactions?reference=INV-001", t).json("items.0")
        val id = tx.get("id").asString()
        val ok = api.patch("${base(fx)}/transactions/$id/category", mapOf("categoryId" to cat.text("id"), "reason" to "Facture client", "version" to 0), t)
        assertThat(ok.status).isEqualTo(200)
        assertThat(ok.text("categoryName")).isEqualTo("Ventes")
        val stale = api.patch("${base(fx)}/transactions/$id/category", mapOf("categoryId" to null, "version" to 0), t)
        assertThat(stale.status).isEqualTo(409)
        val detail = api.get("${base(fx)}/transactions/$id", t)
        assertThat(detail.json("changes.0.field").asString()).isEqualTo("category")
        assertThat(detail.json("changes.0.newValue").asString()).isEqualTo("Ventes")
        assertThat(detail.json("originalData").get("Montant").asString()).isEqualTo("150 000")
        assertThat(api.get("${base(fx)}/transactions?uncategorized=true", t).json("totalItems").asLong()).isEqualTo(3)
        // a category of another organization is not usable
        val other = api.orgWithAccounts()
        val foreignCat = api.post("/api/v1/organizations/${other.orgId}/categories", mapOf("name" to "X", "kind" to "ANY"), other.owner.accessToken)
        assertThat(api.patch("${base(fx)}/transactions/$id/category", mapOf("categoryId" to foreignCat.text("id")), t).status).isEqualTo(404)
    }

    @Test
    fun `imported financial facts are immutable at database level`() {
        val fx = seeded()
        val id = jdbc.sql("SELECT id FROM financial_transaction WHERE account_id = :a LIMIT 1").param("a", fx.bankAccountId).query(java.util.UUID::class.java).single()
        assertThrows<DataAccessException> { jdbc.sql("UPDATE financial_transaction SET amount_minor = 1 WHERE id = :id").param("id", id).update() }
        assertThrows<DataAccessException> { jdbc.sql("UPDATE financial_transaction SET booking_date = '2020-01-01' WHERE id = :id").param("id", id).update() }
        assertThrows<DataAccessException> { jdbc.sql("DELETE FROM financial_transaction WHERE id = :id").param("id", id).update() }
        // annotations remain editable
        jdbc.sql("UPDATE financial_transaction SET internal_reference = 'X1' WHERE id = :id").param("id", id).update()
    }

    @Test
    fun `comments are stored with their author`() {
        val fx = seeded()
        val id = api.get("${base(fx)}/transactions?reference=INV-001", fx.owner.accessToken).json("items.0.id").asString()
        assertThat(api.post("${base(fx)}/transactions/$id/comments", mapOf("body" to "Verifie avec le client"), fx.owner.accessToken).status).isEqualTo(201)
        val detail = api.get("${base(fx)}/transactions/$id", fx.owner.accessToken)
        assertThat(detail.json("comments.0.authorId").asString()).isEqualTo(fx.owner.userId.toString())
    }

    @Test
    fun `summary sums imported flows exactly and labels them as unverified`() {
        val fx = seeded()
        val s = api.get("${base(fx)}/transactions/summary", fx.owner.accessToken)
        assertThat(s.text("nature")).isEqualTo("IMPORTED_FLOWS_NOT_A_VERIFIED_BALANCE")
        val xof = s.json("byCurrency.0")
        assertThat(xof.get("currency").asString()).isEqualTo("XOF")
        assertThat(xof.get("creditsMinor").asLong()).isEqualTo(230000)
        assertThat(xof.get("debitsMinor").asLong()).isEqualTo(-26000)
        assertThat(xof.get("netFlowMinor").asLong()).isEqualTo(204000)
        assertThat(xof.get("transactionCount").asLong()).isEqualTo(4)
    }

    @Test
    fun `CSV export neutralizes formulas, is audited and requires the export permission`() {
        val fx = seeded()
        val r = api.get("${base(fx)}/transactions/export", fx.owner.accessToken)
        assertThat(r.status).isEqualTo(200)
        assertThat(r.headers["Content-Type"]).startsWith("text/csv")
        assertThat(r.raw).contains("\"'=HYPERLINK(\"\"http://evil\"\")\"")
        assertThat(r.raw.lines().filter { it.isNotBlank() }).hasSize(5)
        assertThat(r.raw).contains(",150000,150000,")
        val audited = jdbc.sql("SELECT count(*) FROM audit_event WHERE organization_id = :o AND action = 'transaction.exported'")
            .param("o", fx.orgId).query(Long::class.java).single()
        assertThat(audited).isEqualTo(1)
        val viewer = api.signUp()
        api.addMember(fx.owner, fx.orgId, viewer, "VIEWER")
        val denied = api.get("${base(fx)}/transactions/export", viewer.accessToken)
        assertThat(denied.status).isEqualTo(403)
        assertThat(denied.headers["Content-Type"]).contains("problem+json")
    }

    @Test
    fun `transactions of another organization are invisible`() {
        val fx = seeded()
        val other = api.orgWithAccounts()
        val id = api.get("${base(fx)}/transactions", fx.owner.accessToken).json("items").items().first().get("id").asString()
        assertThat(api.get("/api/v1/organizations/${other.orgId}/transactions/$id", other.owner.accessToken).status).isEqualTo(404)
        assertThat(api.get("${base(fx)}/transactions/$id", other.owner.accessToken).status).isEqualTo(404)
        assertThat(api.post("/api/v1/organizations/${other.orgId}/transactions/$id/comments", mapOf("body" to "x"), other.owner.accessToken).status).isEqualTo(404)
        assertThat(api.get("/api/v1/organizations/${other.orgId}/transactions", other.owner.accessToken).json("totalItems").asLong()).isZero()
    }
}
