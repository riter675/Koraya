package com.fincore.financialdata

import com.fincore.support.IntegrationTest
import com.fincore.support.Session
import com.fincore.support.importCsv
import com.fincore.support.items
import com.fincore.support.orgWithAccounts
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.util.UUID

/** V2 lot B: renaming and archiving reference data, revising budgets. */
class ReferenceDataLifecycleIT : IntegrationTest() {

    private val csv = """
        Date;Libelle;Montant;Reference
        03/11/2026;Achat fournitures bureau;-25 000;
        05/11/2026;Achat cartouches;-12 000;
    """.trimIndent()

    private fun ifMatch(v: Long) = mapOf("If-Match" to "\"$v\"")

    // --- Sources and accounts -------------------------------------------------------------

    @Test
    fun `sources and accounts can be renamed under If-Match, archived safely and restored`() {
        val fx = api.orgWithAccounts()
        val base = "/api/v1/organizations/${fx.orgId}"
        val token = fx.owner.accessToken
        val sourceId = api.get("$base/accounts", token).body!!.items().first { it.get("id").asString() == fx.bankAccountId.toString() }.get("sourceId").asString()

        val src = api.get("$base/sources/$sourceId", token)
        assertThat(src.headers["ETag"]).isEqualTo("\"0\"")
        assertThat(api.patch("$base/sources/$sourceId", mapOf("name" to "Comptabilite"), token, ifMatch(0)).code).isEqualTo("DUPLICATE_NAME")
        assertThat(api.patch("$base/sources/$sourceId", mapOf("name" to "Banque Atlantique"), token).status).`as`("If-Match is required").isIn(400, 428)
        val renamed = api.patch("$base/sources/$sourceId", mapOf("name" to "Banque Atlantique"), token, ifMatch(0))
        assertThat(renamed.status).isEqualTo(200)
        assertThat(renamed.headers["ETag"]).isEqualTo("\"1\"")
        assertThat(renamed.text("type")).isEqualTo("BANK")
        assertThat(api.patch("$base/sources/$sourceId", mapOf("name" to "Autre"), token, ifMatch(0)).code).isEqualTo("CONCURRENT_MODIFICATION")

        // Accounts: name and displayed identifier only; the full number is never stored.
        val acc = api.patch("$base/accounts/${fx.bankAccountId}", mapOf("name" to "Compte principal", "identifier" to "TG05 0001 9876"), token, ifMatch(0))
        assertThat(acc.status).isEqualTo(200)
        assertThat(acc.text("identifierLast4")).isEqualTo("9876")
        assertThat(acc.text("currency")).isEqualTo("XOF")
        val cleared = api.patch("$base/accounts/${fx.bankAccountId}", mapOf("identifier" to ""), token, ifMatch(1))
        assertThat(cleared.body!!.has("identifierLast4")).isFalse()

        // A source with an active account cannot be archived; the account can, and keeps its transactions.
        check(api.importCsv(fx, fx.bankAccountId, csv).status == 202)
        outbox.drain()
        assertThat(api.delete("$base/sources/$sourceId", token).code).isEqualTo("SOURCE_HAS_ACCOUNTS")
        assertThat(api.delete("$base/accounts/${fx.bankAccountId}", token).status).isEqualTo(204)
        assertThat(api.get("$base/accounts", token).body!!.items().map { it.get("id").asString() }).doesNotContain(fx.bankAccountId.toString())
        assertThat(api.get("$base/transactions?accountId=${fx.bankAccountId}", token).json("totalItems").asLong()).isEqualTo(2)
        assertThat(api.importCsv(fx, fx.bankAccountId, csv, fileName = "autre.csv").status).`as`("no import into an archived account").isEqualTo(404)
        assertThat(api.patch("$base/accounts/${fx.bankAccountId}", mapOf("name" to "x"), token, ifMatch(3)).code).isEqualTo("ARCHIVED")

        assertThat(api.delete("$base/sources/$sourceId", token).status).isEqualTo(204)
        val all = api.get("$base/sources?includeArchived=true", token).body!!.items()
        assertThat(all.single { it.get("id").asString() == sourceId }.get("archived").asBoolean()).isTrue()
        assertThat(api.post("$base/accounts/${fx.bankAccountId}/restore", null, token).code).isEqualTo("SOURCE_ARCHIVED")
        assertThat(api.post("$base/sources/$sourceId/restore", null, token).status).isEqualTo(200)
        assertThat(api.post("$base/accounts/${fx.bankAccountId}/restore", null, token).status).isEqualTo(200)

        val actions = jdbc.sql("SELECT action FROM audit_event WHERE organization_id = :o AND object_type IN ('financial_source', 'financial_account')")
            .param("o", fx.orgId).query(String::class.java).list()
        assertThat(actions).contains("financial_source.renamed", "financial_account.updated", "financial_account.archived",
            "financial_source.archived", "financial_source.restored", "financial_account.restored")
    }

    @Test
    fun `reference data management needs SOURCE_MANAGE and stays inside the tenant`() {
        val fx = api.orgWithAccounts()
        val base = "/api/v1/organizations/${fx.orgId}"
        val viewer = api.signUp()
        api.addMember(fx.owner, fx.orgId, viewer, "VIEWER")
        assertThat(api.patch("$base/accounts/${fx.bankAccountId}", mapOf("name" to "x"), viewer.accessToken, ifMatch(0)).status).isEqualTo(403)
        assertThat(api.delete("$base/accounts/${fx.bankAccountId}", viewer.accessToken).status).isEqualTo(403)

        val other = api.orgWithAccounts()
        val foreign = "/api/v1/organizations/${other.orgId}/accounts/${fx.bankAccountId}"
        assertThat(api.patch(foreign, mapOf("name" to "x"), other.owner.accessToken, ifMatch(0)).status).isEqualTo(404)
        assertThat(api.delete(foreign, other.owner.accessToken).status).isEqualTo(404)
    }

    // --- Categories -----------------------------------------------------------------------

    @Test
    fun `archiving a category keeps history, can reassign transactions and refuses while expenses use it`() {
        val fx = api.orgWithAccounts()
        val base = "/api/v1/organizations/${fx.orgId}"
        val token = fx.owner.accessToken
        val cat = { name: String, kind: String -> api.post("$base/categories", mapOf("name" to name, "kind" to kind), token).text("id") }
        val supplies = cat("Fournitures", "EXPENSE")
        val office = cat("Bureau", "EXPENSE")
        check(api.importCsv(fx, fx.bankAccountId, csv).status == 202)
        outbox.drain()
        val txs = jdbc.sql("SELECT id FROM financial_transaction WHERE account_id = :a").param("a", fx.bankAccountId).query(UUID::class.java).list()
        txs.forEach { check(api.patch("$base/transactions/$it/category", mapOf("categoryId" to supplies), token).status == 200) }

        // Rename under If-Match; a kind change to INCOME is refused once expenses or budgets use it.
        assertThat(api.get("$base/categories/$supplies", token).headers["ETag"]).isEqualTo("\"0\"")
        val renamed = api.patch("$base/categories/$supplies", mapOf("name" to "Fournitures de bureau"), token, ifMatch(0))
        assertThat(renamed.status).isEqualTo(200)
        assertThat(renamed.json("version").asLong()).isEqualTo(1)
        assertThat(api.patch("$base/categories/$supplies", mapOf("name" to "Bureau"), token, ifMatch(1)).code).isEqualTo("DUPLICATE_NAME")

        val draft = api.post("$base/expenses", mapOf("description" to "Agrafes", "amount" to "3000", "currency" to "XOF",
            "expenseDate" to "2026-11-03", "categoryId" to supplies), token)
        check(draft.status == 201) { draft.raw }
        assertThat(api.patch("$base/categories/$supplies", mapOf("kind" to "INCOME"), token, ifMatch(1)).code).isEqualTo("CATEGORY_IN_USE")
        assertThat(api.post("$base/categories/$supplies/archive", null, token).code).isEqualTo("CATEGORY_IN_USE")
        check(api.post("$base/expenses/${draft.text("id")}/cancel", null, token).status == 200)

        assertThat(api.post("$base/categories/$supplies/archive", mapOf("reassignTo" to supplies), token).code).isEqualTo("INVALID_CATEGORY")
        val archived = api.post("$base/categories/$supplies/archive", mapOf("reassignTo" to office, "reason" to "Fusion des catégories"), token)
        assertThat(archived.status).isEqualTo(200)
        assertThat(archived.json("reassignedTransactions").asLong()).isEqualTo(2)

        // Each moved transaction carries its own change entry, like a manual recategorization.
        val detail = api.get("$base/transactions/${txs.first()}", token)
        val last = detail.json("changes").items().last()
        assertThat(last.get("field").asString()).isEqualTo("category")
        assertThat(last.get("oldValue").asString()).isEqualTo("Fournitures de bureau")
        assertThat(last.get("newValue").asString()).isEqualTo("Bureau")
        assertThat(last.get("reason").asString()).isEqualTo("Fusion des catégories")

        assertThat(api.get("$base/categories", token).body!!.items().map { it.get("id").asString() }).doesNotContain(supplies)
        assertThat(api.get("$base/categories?includeArchived=true", token).body!!.items().single { it.get("id").asString() == supplies }
            .get("archived").asBoolean()).isTrue()
        assertThat(api.patch("$base/transactions/${txs.first()}/category", mapOf("categoryId" to supplies), token).status).isIn(404, 422)

        // Archive without reassignment: transactions keep the archived category (reports unchanged).
        assertThat(api.post("$base/categories/$office/archive", null, token).json("reassignedTransactions").asLong()).isZero()
        assertThat(jdbc.sql("SELECT count(*) FROM financial_transaction WHERE category_id = :c").param("c", UUID.fromString(office))
            .query(Long::class.java).single()).isEqualTo(2)
        assertThat(api.post("$base/categories/$office/restore", null, token).status).isEqualTo(200)
    }

    // --- Budgets --------------------------------------------------------------------------

    private data class Budgeting(val base: String, val manager: Session, val accountant: Session, val categoryId: String, val budgetId: String)

    private fun budgeting(): Budgeting {
        val fx = api.orgWithAccounts()
        val base = "/api/v1/organizations/${fx.orgId}"
        val manager = api.signUp()
        val accountant = api.signUp()
        api.addMember(fx.owner, fx.orgId, manager, "FINANCE_MANAGER")
        api.addMember(fx.owner, fx.orgId, accountant, "ACCOUNTANT")
        val cat = api.post("$base/categories", mapOf("name" to "Fournitures", "kind" to "EXPENSE"), fx.owner.accessToken).text("id")
        val b = api.post("$base/budgets", mapOf("name" to "Fournitures novembre", "categoryId" to cat, "currency" to "XOF", "amount" to "100000",
            "periodStart" to "2026-11-01", "periodEnd" to "2026-11-30"), manager.accessToken)
        check(b.status == 201) { b.raw }
        return Budgeting(base, manager, accountant, cat, b.text("id"))
    }

    @Test
    fun `budget revision needs If-Match and a reason, keeps every version and protects usage`() {
        val b = budgeting()
        val path = "${b.base}/budgets/${b.budgetId}"
        assertThat(api.get(path, b.manager.accessToken).headers["ETag"]).isEqualTo("\"0\"")

        assertThat(api.patch(path, mapOf("amount" to "150000"), b.manager.accessToken, ifMatch(0)).code).isEqualTo("REASON_REQUIRED")
        assertThat(api.patch(path, mapOf("amount" to "150000", "reason" to "x"), b.accountant.accessToken, ifMatch(0)).status).isEqualTo(403)
        val raised = api.patch(path, mapOf("amount" to "150000", "reason" to "Rentrée : besoins en papeterie"), b.manager.accessToken, ifMatch(0))
        assertThat(raised.status).isEqualTo(200)
        assertThat(raised.json("amountMinor").asLong()).isEqualTo(150000)
        assertThat(raised.json("version").asLong()).isEqualTo(1)
        assertThat(api.patch(path, mapOf("name" to "Autre"), b.manager.accessToken, ifMatch(0)).code).isEqualTo("CONCURRENT_MODIFICATION")
        // A name or threshold change needs no reason.
        assertThat(api.patch(path, mapOf("warningThresholdPct" to 90), b.manager.accessToken, ifMatch(1)).status).isEqualTo(200)

        // Usage: a submitted 120 000 expense; lowering below it is refused unless explicitly accepted.
        val e = api.post("${b.base}/expenses", mapOf("description" to "Ramettes", "amount" to "120000", "currency" to "XOF",
            "expenseDate" to "2026-11-03", "categoryId" to b.categoryId), b.accountant.accessToken)
        check(api.post("${b.base}/expenses/${e.text("id")}/submit", null, b.accountant.accessToken).status == 200)
        assertThat(api.patch(path, mapOf("amount" to "100000", "reason" to "Coupe budgétaire"), b.manager.accessToken, ifMatch(2)).code)
            .isEqualTo("BUDGET_BELOW_USAGE")
        val lowered = api.patch(path, mapOf("amount" to "100000", "reason" to "Coupe budgétaire", "allowBelowUsage" to true), b.manager.accessToken, ifMatch(2))
        assertThat(lowered.status).isEqualTo(200)
        assertThat(lowered.json("committedMinor").asLong()).isEqualTo(120000)

        // The overlap rule still holds for a revised period.
        val dec = api.post("${b.base}/budgets", mapOf("name" to "Décembre", "categoryId" to b.categoryId, "currency" to "XOF", "amount" to "50000",
            "periodStart" to "2026-12-01", "periodEnd" to "2026-12-31"), b.manager.accessToken)
        check(dec.status == 201)
        assertThat(api.patch(path, mapOf("periodEnd" to "2026-12-10", "reason" to "Prolongation", "allowBelowUsage" to true), b.manager.accessToken, ifMatch(3)).code)
            .isEqualTo("BUDGET_OVERLAP")
        assertThat(api.patch(path, mapOf("periodEnd" to "2026-10-01", "reason" to "x"), b.manager.accessToken, ifMatch(3)).code).isEqualTo("INVALID_PERIOD")

        val history = api.get("$path/history", b.accountant.accessToken)
        assertThat(history.status).isEqualTo(200)
        val revisions = history.body!!.items()
        assertThat(revisions.map { it.get("change").asString() }).containsExactly("UPDATED", "UPDATED", "UPDATED", "CREATED")
        val cut = revisions.first()
        assertThat(cut.get("version").asLong()).isEqualTo(3)
        assertThat(cut.get("reason").asString()).isEqualTo("Coupe budgétaire")
        assertThat(cut.get("previous").get("amountMinor").asLong()).isEqualTo(150000)
        assertThat(cut.get("current").get("amountMinor").asLong()).isEqualTo(100000)
        assertThat(cut.get("changedByName").asString()).isNotBlank()

        assertThat(api.delete(path, b.manager.accessToken).status).isEqualTo(204)
        assertThat(api.get("$path/history", b.manager.accessToken).body!!.items().first().get("change").asString()).isEqualTo("ARCHIVED")
        assertThat(api.patch(path, mapOf("name" to "x"), b.manager.accessToken, ifMatch(4)).status).isEqualTo(404)
    }
}
