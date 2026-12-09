package com.fincore.expenses

import com.fincore.support.IntegrationTest
import com.fincore.support.OrgFixture
import com.fincore.support.Session
import com.fincore.support.importCsv
import com.fincore.support.items
import com.fincore.support.orgWithAccounts
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import org.springframework.dao.DataAccessException
import java.util.UUID
import java.util.concurrent.Callable
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors

class BusinessFinanceIT : IntegrationTest() {

    /** Owner + an accountant (creates expenses) + a finance manager (approves) + a viewer. */
    private data class Team(val fx: OrgFixture, val accountant: Session, val manager: Session, val viewer: Session, val categoryId: String) {
        val base get() = "/api/v1/organizations/${fx.orgId}"
    }

    private fun team(): Team {
        val fx = api.orgWithAccounts()
        val accountant = api.signUp()
        val manager = api.signUp()
        val viewer = api.signUp()
        api.addMember(fx.owner, fx.orgId, accountant, "ACCOUNTANT")
        api.addMember(fx.owner, fx.orgId, manager, "FINANCE_MANAGER")
        api.addMember(fx.owner, fx.orgId, viewer, "VIEWER")
        val cat = api.post("/api/v1/organizations/${fx.orgId}/categories", mapOf("name" to "Fournitures", "kind" to "EXPENSE"), fx.owner.accessToken)
        check(cat.status == 201) { cat.raw }
        return Team(fx, accountant, manager, viewer, cat.text("id"))
    }

    private fun expense(t: Team, amount: String = "25000", by: Session = t.accountant, extra: Map<String, Any?> = emptyMap()) =
        api.post("${t.base}/expenses", mapOf(
            "description" to "Ramettes de papier", "amount" to amount, "currency" to "XOF", "expenseDate" to "2026-11-03",
            "categoryId" to t.categoryId,
        ) + extra, by.accessToken)

    private fun submitted(t: Team, amount: String = "25000"): String {
        val e = expense(t, amount)
        check(e.status == 201) { e.raw }
        val id = e.text("id")
        check(api.post("${t.base}/expenses/$id/submit", null, t.accountant.accessToken).status == 200)
        return id
    }

    // --- Suppliers -------------------------------------------------------------------------

    @Test
    fun `supplier lifecycle with validation, duplicates, optimistic locking and archive`() {
        val t = team()
        val bad = api.post("${t.base}/suppliers", mapOf("name" to "", "email" to "nope", "phone" to "90 12 34 56"), t.accountant.accessToken)
        assertThat(bad.status).isEqualTo(422)
        assertThat(bad.json("errors").has("name")).isTrue()
        assertThat(bad.json("errors").has("email")).isTrue()
        assertThat(bad.json("errors").has("phone")).isTrue()

        val s = api.post("${t.base}/suppliers", mapOf("name" to "Librairie du Bon Pasteur", "taxId" to "1000123456", "phone" to "+22890123456"), t.accountant.accessToken)
        assertThat(s.status).isEqualTo(201)
        val id = s.text("id")
        assertThat(api.post("${t.base}/suppliers", mapOf("name" to "librairie du bon pasteur"), t.accountant.accessToken).code).isEqualTo("DUPLICATE_SUPPLIER")
        assertThat(api.post("${t.base}/suppliers", mapOf("name" to "Autre", "taxId" to "1000123456"), t.accountant.accessToken).code).isEqualTo("DUPLICATE_SUPPLIER")

        val got = api.get("${t.base}/suppliers/$id", t.viewer.accessToken)
        assertThat(got.headers["ETag"]).isEqualTo("\"0\"")
        val upd = api.patch("${t.base}/suppliers/$id", mapOf("email" to "Contact@Librairie.TG", "phone" to ""), t.accountant.accessToken, mapOf("If-Match" to "\"0\""))
        assertThat(upd.status).isEqualTo(200)
        assertThat(upd.text("email")).isEqualTo("contact@librairie.tg")
        assertThat(upd.body!!.has("phone")).`as`("cleared field is omitted").isFalse()
        assertThat(upd.json("version").asLong()).isEqualTo(1)
        val stale = api.patch("${t.base}/suppliers/$id", mapOf("notes" to "x"), t.accountant.accessToken, mapOf("If-Match" to "\"0\""))
        assertThat(stale.status).isEqualTo(409)
        assertThat(stale.code).isEqualTo("CONCURRENT_MODIFICATION")

        assertThat(api.get("${t.base}/suppliers?q=pasteur", t.viewer.accessToken).json("totalItems").asLong()).isEqualTo(1)
        assertThat(api.get("${t.base}/suppliers?q=%25", t.viewer.accessToken).json("totalItems").asLong()).isZero()

        assertThat(api.delete("${t.base}/suppliers/$id", t.accountant.accessToken).status).isEqualTo(204)
        assertThat(api.get("${t.base}/suppliers", t.viewer.accessToken).json("totalItems").asLong()).isZero()
        assertThat(expense(t, extra = mapOf("supplierId" to id)).code).isEqualTo("INVALID_SUPPLIER")
        assertThat(api.get("${t.base}/suppliers?includeArchived=true", t.viewer.accessToken).json("totalItems").asLong()).isEqualTo(1)
    }

    @Test
    fun `roles and tenant isolation on business finance`() {
        val t = team()
        val outsider = api.signUp()
        assertThat(api.post("${t.base}/suppliers", mapOf("name" to "X"), t.viewer.accessToken).status).isEqualTo(403)
        assertThat(expense(t, by = t.viewer).status).isEqualTo(403)
        assertThat(api.get("${t.base}/expenses", t.viewer.accessToken).status).isEqualTo(200)
        assertThat(api.get("${t.base}/expenses", outsider.accessToken).status).isEqualTo(404)
        assertThat(api.get("${t.base}/suppliers", outsider.accessToken).status).isEqualTo(404)
        assertThat(api.get("${t.base}/budgets", outsider.accessToken).status).isEqualTo(404)

        // An accountant may create but not approve; budgets are managed by finance managers.
        val id = submitted(t)
        assertThat(api.post("${t.base}/expenses/$id/approve", null, t.accountant.accessToken).status).isEqualTo(403)
        assertThat(api.post("${t.base}/budgets", budgetBody(t), t.accountant.accessToken).status).isEqualTo(403)

        // Another organization cannot see or act on this expense, even with a valid role there.
        val other = api.orgWithAccounts()
        val foreign = "/api/v1/organizations/${other.orgId}/expenses/$id"
        assertThat(api.get(foreign, other.owner.accessToken).status).isEqualTo(404)
        assertThat(api.post("$foreign/approve", null, other.owner.accessToken).status).isEqualTo(404)
        // A category of another tenant cannot be referenced.
        val otherCat = api.post("/api/v1/organizations/${other.orgId}/categories", mapOf("name" to "Loyer", "kind" to "EXPENSE"), other.owner.accessToken).text("id")
        assertThat(expense(t, extra = mapOf("categoryId" to otherCat)).code).isEqualTo("INVALID_CATEGORY")
    }

    // --- Expenses --------------------------------------------------------------------------

    @Test
    fun `expense validation rejects imprecise, negative, future amounts and income categories`() {
        val t = team()
        assertThat(expense(t, amount = "12.5").code).isEqualTo("INVALID_AMOUNT_PRECISION")
        assertThat(expense(t, amount = "-100").code).isEqualTo("INVALID_AMOUNT")
        assertThat(expense(t, amount = "0").code).isEqualTo("INVALID_AMOUNT")
        assertThat(expense(t, extra = mapOf("expenseDate" to "2099-01-01")).code).isEqualTo("INVALID_DATE")
        assertThat(expense(t, extra = mapOf("dueDate" to "2026-10-01")).code).isEqualTo("INVALID_DATE")
        assertThat(expense(t, extra = mapOf("currency" to "XXX")).code).isEqualTo("INVALID_CURRENCY")
        val income = api.post("${t.base}/categories", mapOf("name" to "Ventes", "kind" to "INCOME"), t.fx.owner.accessToken).text("id")
        assertThat(expense(t, extra = mapOf("categoryId" to income)).code).isEqualTo("INVALID_CATEGORY")
        val missing = api.post("${t.base}/expenses", mapOf("amount" to "100"), t.accountant.accessToken)
        assertThat(missing.status).isEqualTo(422)
        assertThat(missing.json("errors").has("description")).isTrue()
        // EUR keeps 2 decimals exactly.
        assertThat(expense(t, amount = "12.50", extra = mapOf("currency" to "EUR", "categoryId" to null)).json("amountMinor").asLong()).isEqualTo(1250)
    }

    @Test
    fun `full lifecycle with four-eyes approval and payment evidenced by an imported debit`() {
        val t = team()
        val csv = "Date;Libelle;Montant;Reference\n04/11/2026;Paiement Librairie;-25 000;CHQ-1\n05/11/2026;Autre debit;-9 999;CHQ-2"
        check(api.importCsv(t.fx, t.fx.bankAccountId, csv).status == 202)
        outbox.drain()
        val debit = jdbc.sql("SELECT id FROM financial_transaction WHERE organization_id = :o AND external_ref = 'CHQ-1'").param("o", t.fx.orgId).query(UUID::class.java).single()
        val other = jdbc.sql("SELECT id FROM financial_transaction WHERE organization_id = :o AND external_ref = 'CHQ-2'").param("o", t.fx.orgId).query(UUID::class.java).single()

        val created = expense(t)
        assertThat(created.status).isEqualTo(201)
        assertThat(created.text("status")).isEqualTo("DRAFT")
        val id = created.text("id")

        // Only the author edits a draft, at the version read.
        assertThat(api.patch("${t.base}/expenses/$id", mapOf("description" to "x"), t.manager.accessToken, mapOf("If-Match" to "0")).status).isEqualTo(403)
        val edited = api.patch("${t.base}/expenses/$id", mapOf("invoiceReference" to "FAC-2026-118"), t.accountant.accessToken, mapOf("If-Match" to "\"0\""))
        assertThat(edited.status).isEqualTo(200)
        assertThat(api.patch("${t.base}/expenses/$id", mapOf("description" to "y"), t.accountant.accessToken, mapOf("If-Match" to "\"0\"")).code)
            .isEqualTo("CONCURRENT_MODIFICATION")

        // Payment cannot be recorded before approval.
        assertThat(api.post("${t.base}/expenses/$id/payment", mapOf("paidOn" to "2026-11-04"), t.accountant.accessToken).code).isEqualTo("INVALID_EXPENSE_STATE")
        assertThat(api.post("${t.base}/expenses/$id/submit", null, t.manager.accessToken).status).isEqualTo(403)
        assertThat(api.post("${t.base}/expenses/$id/submit", null, t.accountant.accessToken).text("status")).isEqualTo("SUBMITTED")
        assertThat(api.patch("${t.base}/expenses/$id", mapOf("description" to "z"), t.accountant.accessToken, mapOf("If-Match" to "\"2\"")).code)
            .isEqualTo("INVALID_EXPENSE_STATE")

        // Four-eyes: the owner authored nothing here, but an approver cannot approve their own expense.
        val own = expense(t, by = t.manager).text("id")
        api.post("${t.base}/expenses/$own/submit", null, t.manager.accessToken)
        val self = api.post("${t.base}/expenses/$own/approve", null, t.manager.accessToken)
        assertThat(self.status).isEqualTo(403)
        assertThat(self.code).isEqualTo("FOUR_EYES_REQUIRED")

        val approved = api.post("${t.base}/expenses/$id/approve", null, t.manager.accessToken)
        assertThat(approved.status).isEqualTo(200)
        assertThat(approved.text("status")).isEqualTo("APPROVED")
        assertThat(approved.text("decidedBy")).isEqualTo(t.manager.userId.toString())
        assertThat(api.post("${t.base}/expenses/$id/approve", null, t.manager.accessToken).code).isEqualTo("INVALID_EXPENSE_STATE")

        // Evidence must be a debit of exactly the amount.
        assertThat(api.post("${t.base}/expenses/$id/payment", mapOf("paidOn" to "2026-11-04", "transactionId" to other), t.accountant.accessToken).code)
            .isEqualTo("PAYMENT_AMOUNT_MISMATCH")
        assertThat(api.post("${t.base}/expenses/$id/payment", mapOf("paidOn" to "2099-01-01"), t.accountant.accessToken).code).isEqualTo("INVALID_DATE")
        val paid = api.post("${t.base}/expenses/$id/payment", mapOf("paidOn" to "2026-11-04", "paymentReference" to "CHQ-1", "transactionId" to debit), t.accountant.accessToken)
        assertThat(paid.status).isEqualTo(200)
        assertThat(paid.text("status")).isEqualTo("PAID")
        assertThat(paid.text("paymentTransactionId")).isEqualTo(debit.toString())

        // The same bank debit cannot evidence a second expense.
        val second = submitted(t)
        api.post("${t.base}/expenses/$second/approve", null, t.manager.accessToken)
        assertThat(api.post("${t.base}/expenses/$second/payment", mapOf("paidOn" to "2026-11-04", "transactionId" to debit), t.accountant.accessToken).code)
            .isEqualTo("TRANSACTION_ALREADY_LINKED")

        val actions = jdbc.sql("SELECT action FROM audit_event WHERE organization_id = :o AND object_id = :id ORDER BY occurred_at")
            .param("o", t.fx.orgId).param("id", id).query(String::class.java).list()
        assertThat(actions).containsExactly("expense.created", "expense.updated", "expense.submitted", "expense.approved", "expense.payment_recorded")
        val denied = jdbc.sql("SELECT count(*) FROM audit_event WHERE object_id = :id AND action = 'expense.self_decision_denied'")
            .param("id", own).query(Long::class.java).single()
        assertThat(denied).isEqualTo(1)

        assertThat(api.get("${t.base}/expenses?status=PAID", t.viewer.accessToken).json("totalItems").asLong()).isEqualTo(1)
        assertThat(api.get("${t.base}/expenses?mine=true", t.manager.accessToken).json("totalItems").asLong()).isEqualTo(1)
    }

    @Test
    fun `rejection requires a reason and is terminal, cancellation rules`() {
        val t = team()
        val id = submitted(t)
        assertThat(api.post("${t.base}/expenses/$id/reject", mapOf("reason" to "non"), t.manager.accessToken).code).isEqualTo("REASON_REQUIRED")
        val rejected = api.post("${t.base}/expenses/$id/reject", mapOf("reason" to "Facture originale manquante"), t.manager.accessToken)
        assertThat(rejected.text("status")).isEqualTo("REJECTED")
        assertThat(api.post("${t.base}/expenses/$id/approve", null, t.manager.accessToken).code).isEqualTo("INVALID_EXPENSE_STATE")
        assertThat(api.post("${t.base}/expenses/$id/cancel", null, t.accountant.accessToken).code).isEqualTo("INVALID_EXPENSE_STATE")

        val draft = expense(t).text("id")
        val stranger = api.signUp()
        api.addMember(t.fx.owner, t.fx.orgId, stranger, "OPERATOR")
        assertThat(api.post("${t.base}/expenses/$draft/cancel", null, stranger.accessToken).status).isEqualTo(403)
        assertThat(api.post("${t.base}/expenses/$draft/cancel", null, t.accountant.accessToken).text("status")).isEqualTo("CANCELLED")
    }

    @Test
    fun `database refuses an expense decided by its own author`() {
        val t = team()
        val id = UUID.fromString(submitted(t))
        assertThrows<DataAccessException> {
            jdbc.sql("UPDATE expense SET status = 'APPROVED', decided_by = created_by, decided_at = now() WHERE id = :id").param("id", id).update()
        }
        assertThrows<DataAccessException> {
            jdbc.sql("UPDATE expense SET status = 'PAID' WHERE id = :id").param("id", id).update()
        }
    }

    @Test
    fun `expense creation is idempotent`() {
        val t = team()
        val body = mapOf("description" to "Toner", "amount" to "45000", "currency" to "XOF", "expenseDate" to "2026-11-05")
        val h = mapOf("Idempotency-Key" to "exp-create-0001")
        val a = api.post("${t.base}/expenses", body, t.accountant.accessToken, h)
        val b = api.post("${t.base}/expenses", body, t.accountant.accessToken, h)
        assertThat(a.status).isEqualTo(201)
        assertThat(b.status).isEqualTo(201)
        assertThat(b.text("id")).isEqualTo(a.text("id"))
        assertThat(b.headers["Idempotent-Replayed"]).isEqualTo("true")
        assertThat(api.post("${t.base}/expenses", body + ("amount" to "46000"), t.accountant.accessToken, h).code).isEqualTo("IDEMPOTENCY_KEY_REUSED")
        assertThat(api.get("${t.base}/expenses", t.viewer.accessToken).json("totalItems").asLong()).isEqualTo(1)
    }

    // --- Budgets ---------------------------------------------------------------------------

    private fun budgetBody(t: Team, amount: String = "100000", start: String = "2026-11-01", end: String = "2026-11-30") = mapOf(
        "name" to "Fournitures novembre", "categoryId" to t.categoryId, "currency" to "XOF", "amount" to amount,
        "periodStart" to start, "periodEnd" to end,
    )

    @Test
    fun `budget consumption, overlap protection and override of an overrun`() {
        val t = team()
        val b = api.post("${t.base}/budgets", budgetBody(t), t.manager.accessToken)
        assertThat(b.status).isEqualTo(201)
        val budgetId = b.text("id")
        assertThat(api.post("${t.base}/budgets", budgetBody(t, start = "2026-11-15", end = "2026-12-15"), t.manager.accessToken).code).isEqualTo("BUDGET_OVERLAP")
        assertThat(api.post("${t.base}/budgets", budgetBody(t, start = "2026-12-01", end = "2026-12-31"), t.manager.accessToken).status).isEqualTo(201)
        assertThat(api.post("${t.base}/budgets", budgetBody(t, start = "2026-01-01", end = "2027-06-30"), t.manager.accessToken).code).isEqualTo("PERIOD_TOO_LARGE")

        val e1 = submitted(t, "70000")
        assertThat(api.get("${t.base}/budgets/$budgetId", t.viewer.accessToken).json("committedMinor").asLong()).isEqualTo(70000)
        api.post("${t.base}/expenses/$e1/approve", null, t.manager.accessToken)
        val afterFirst = api.get("${t.base}/budgets/$budgetId", t.viewer.accessToken)
        assertThat(afterFirst.json("consumedMinor").asLong()).isEqualTo(70000)
        assertThat(afterFirst.json("utilisationBasisPoints").asLong()).isEqualTo(7000)
        assertThat(afterFirst.text("health")).isEqualTo("OK")

        val e2 = submitted(t, "40000")
        val blocked = api.post("${t.base}/expenses/$e2/approve", null, t.manager.accessToken)
        assertThat(blocked.status).isEqualTo(422)
        assertThat(blocked.code).isEqualTo("BUDGET_EXCEEDED")
        assertThat(api.post("${t.base}/expenses/$e2/approve", mapOf("acknowledgeBudgetOverrun" to true), t.manager.accessToken).code).isEqualTo("REASON_REQUIRED")
        val forced = api.post("${t.base}/expenses/$e2/approve",
            mapOf("acknowledgeBudgetOverrun" to true, "reason" to "Rentree scolaire, valide par la direction"), t.manager.accessToken)
        assertThat(forced.status).isEqualTo(200)
        assertThat(forced.json("budgetOverride").asBoolean()).isTrue()
        val over = api.get("${t.base}/budgets/$budgetId", t.viewer.accessToken)
        assertThat(over.text("health")).isEqualTo("EXCEEDED")
        assertThat(over.json("remainingMinor").asLong()).isEqualTo(-10000)

        assertThat(api.get("${t.base}/budgets?activeOn=2026-11-10", t.viewer.accessToken).body!!.items()).hasSize(1)
        assertThat(api.delete("${t.base}/budgets/$budgetId", t.manager.accessToken).status).isEqualTo(204)
        assertThat(api.post("${t.base}/budgets", budgetBody(t), t.manager.accessToken).status).isEqualTo(201)
    }

    @Test
    fun `concurrent approvals cannot both slip under the budget`() {
        val t = team()
        api.post("${t.base}/budgets", budgetBody(t), t.manager.accessToken)
        val ids = listOf(submitted(t, "60000"), submitted(t, "60000"))
        val pool = Executors.newFixedThreadPool(2)
        val start = CountDownLatch(1)
        val futures = ids.map { id -> pool.submit(Callable { start.await(); api.post("${t.base}/expenses/$id/approve", null, t.manager.accessToken) }) }
        start.countDown()
        val results = futures.map { it.get() }
        pool.shutdown()
        assertThat(results.map { it.status }.sorted()).isEqualTo(listOf(200, 422))
        assertThat(results.single { it.status == 422 }.code).isEqualTo("BUDGET_EXCEEDED")
        val approved = jdbc.sql("SELECT count(*) FROM expense WHERE organization_id = :o AND status = 'APPROVED'").param("o", t.fx.orgId).query(Long::class.java).single()
        assertThat(approved).isEqualTo(1)
    }
}
