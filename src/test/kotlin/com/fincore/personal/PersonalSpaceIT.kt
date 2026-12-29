package com.fincore.personal

import com.fincore.support.IntegrationTest
import com.fincore.support.Session
import com.fincore.support.importCsv
import com.fincore.support.items
import com.fincore.support.orgWithAccounts
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.transaction.support.TransactionTemplate
import java.time.LocalDate
import java.util.UUID
import java.util.concurrent.Callable
import java.util.concurrent.Executors

/**
 * ADR-0024: a personal space belongs to its owner alone. Nobody else reaches it, whatever their role elsewhere, by
 * path, by resource id, with an API key or through the database; business features cannot exist inside it; and
 * KORAYA Entreprise keeps behaving exactly as before.
 */
class PersonalSpaceIT : IntegrationTest() {
    @Autowired lateinit var tx: TransactionTemplate

    private fun count(sql: String, id: UUID) = adminJdbc.sql(sql).param("i", id).query(Long::class.java).single()!!

    @Test
    fun `opening is idempotent, the space is hidden from the organization list and shows only personal permissions`() {
        val s = api.signUp()
        assertThat(api.get("/api/v1/me/personal-space", s.accessToken).let { it.status to it.code }).isEqualTo(404 to "PERSONAL_SPACE_NOT_FOUND")
        val business = api.createOrg(s)

        val first = api.post("/api/v1/me/personal-space", mapOf("defaultCurrency" to "XOF"), s.accessToken)
        assertThat(first.status).isEqualTo(201)
        assertThat(first.json("created").asBoolean()).isTrue()
        val again = api.post("/api/v1/me/personal-space", null, s.accessToken)
        assertThat(again.status).isEqualTo(200)
        assertThat(again.text("id")).isEqualTo(first.text("id"))
        assertThat(api.get("/api/v1/me/personal-space", s.accessToken).text("id")).isEqualTo(first.text("id"))

        val orgs = api.get("/api/v1/organizations", s.accessToken)
        assertThat(orgs.body!!.items().map { it.get("id").asString() }).containsExactly(business.toString())

        val space = api.get("/api/v1/organizations/${first.text("id")}", s.accessToken)
        assertThat(space.status).isEqualTo(200)
        assertThat(space.text("kind")).isEqualTo("PERSONAL")
        val permissions = space.json("myPermissions").items().map { it.asString() }
        assertThat(permissions).contains("TRANSACTION_RECORD", "BALANCE_DECLARE", "BALANCE_READ", "IMPORT_CREATE")
            .doesNotContain("MEMBER_MANAGE", "API_KEY_MANAGE", "EXPENSE_CREATE", "RECONCILIATION_MATCH", "BUDGET_MANAGE")
        val org = api.get("/api/v1/organizations/$business", s.accessToken)
        assertThat(org.text("kind")).isEqualTo("BUSINESS")
        assertThat(org.json("myPermissions").items().map { it.asString() }).contains("MEMBER_MANAGE").doesNotContain("TRANSACTION_RECORD", "BALANCE_DECLARE")

        val id = UUID.fromString(first.text("id"))
        assertThat(api.get("/api/v1/organizations/$id/categories", s.accessToken).body!!.size()).isGreaterThanOrEqualTo(10)
        assertThat(count("SELECT count(*) FROM audit_event WHERE organization_id = :i AND action = 'personal_space.created'", id)).isEqualTo(1)
        // API keys never act on /me endpoints.
        assertThat(api.post("/api/v1/me/personal-space", null).status).isEqualTo(401)
    }

    @Test
    fun `concurrent first openings create exactly one space`() {
        val s = api.signUp()
        val pool = Executors.newFixedThreadPool(6)
        val results = try {
            pool.invokeAll((1..6).map { Callable { api.post("/api/v1/me/personal-space", null, s.accessToken) } }).map { it.get() }
        } finally { pool.shutdown() }
        assertThat(results.map { it.status }).allMatch { it == 200 || it == 201 }
        assertThat(results.count { it.status == 201 }).isEqualTo(1)
        assertThat(results.map { it.text("id") }.toSet()).hasSize(1)
        assertThat(adminJdbc.sql("SELECT count(*) FROM organization WHERE created_by = :u AND kind = 'PERSONAL'").param("u", s.userId)
            .query(Long::class.java).single()).isEqualTo(1)
    }

    @Test
    fun `business features do not exist in a personal space, at the API and in the database`() {
        val p = api.personal()
        val t = p.owner.accessToken
        val refused = listOf(
            api.post("${p.path}/members", mapOf("email" to api.uniqueEmail("guest"), "role" to "VIEWER"), t),
            api.get("${p.path}/members", t),
            api.post("${p.path}/api-keys", mapOf("name" to "Fuite", "scopes" to listOf("TRANSACTION_READ")), t),
            api.post("${p.path}/webhooks", mapOf("url" to "https://example.test/hook", "eventTypes" to listOf("import.completed")), t),
            api.post("${p.path}/suppliers", mapOf("name" to "Boutique"), t),
            api.post("${p.path}/expenses", mapOf("description" to "Repas", "amount" to "5000", "currency" to "XOF", "expenseDate" to "2026-11-03"), t),
            api.get("${p.path}/budgets", t),
            api.post("${p.path}/reconciliation/automatic", mapOf("statementAccountId" to p.bank, "bookAccountId" to p.cash, "from" to "2026-11-01", "to" to "2026-11-30"), t),
            api.get("${p.path}/reports/cash-flow?from=2026-11-01&to=2026-11-30", t),
            api.patch(p.path, mapOf("version" to 0, "legalName" to "Ma société"), t, ifMatch(0)),
        )
        assertThat(refused.map { "${it.status} ${it.code}" }).allMatch { it == "403 NOT_AVAILABLE_FOR_SPACE_KIND" }

        val stranger = api.signUp()
        val guard = "a personal space belongs to its owner only"
        assertThatThrownBy {
            adminJdbc.sql("INSERT INTO organization_member (id, organization_id, user_id, role, status) VALUES (:id, :o, :u, 'VIEWER', 'ACTIVE')")
                .param("id", UUID.randomUUID()).param("o", p.spaceId).param("u", stranger.userId).update()
        }.hasStackTraceContaining(guard)
        assertThatThrownBy {
            adminJdbc.sql("UPDATE organization_member SET role = 'VIEWER' WHERE organization_id = :o").param("o", p.spaceId).update()
        }.hasStackTraceContaining(guard)
        // The owner stays an active member: a revoked owner would leave a space nobody can reach.
        assertThatThrownBy {
            adminJdbc.sql("UPDATE organization_member SET status = 'REVOKED', revoked_at = now() WHERE organization_id = :o").param("o", p.spaceId).update()
        }.hasStackTraceContaining(guard)
        assertThat(api.delete("${p.path}/members/${p.owner.userId}", t).status).`as`("the owner cannot leave").isIn(403, 422)
        assertThatThrownBy {
            adminJdbc.sql(
                """INSERT INTO organization_invitation (id, organization_id, email_normalized, role, token_hash, status, invited_by, expires_at)
                   VALUES (:id, :o, 'x@example.test', 'VIEWER', :h, 'PENDING', :u, now() + interval '1 day')""",
            ).param("id", UUID.randomUUID()).param("o", p.spaceId).param("h", ByteArray(32) { 7 }).param("u", p.owner.userId).update()
        }.hasStackTraceContaining("not available in a personal space")
        assertThatThrownBy {
            adminJdbc.sql("INSERT INTO supplier (id, organization_id, name, created_by) VALUES (:id, :o, 'Boutique', :u)")
                .param("id", UUID.randomUUID()).param("o", p.spaceId).param("u", p.owner.userId).update()
        }.hasStackTraceContaining("not available in a personal space")
        assertThatThrownBy {
            adminJdbc.sql("UPDATE organization SET kind = 'BUSINESS' WHERE id = :o").param("o", p.spaceId).update()
        }.hasStackTraceContaining("never changes")
        assertThatThrownBy {
            adminJdbc.sql("INSERT INTO organization (id, legal_name, country, created_by, kind) VALUES (:id, 'Deuxième', 'TG', :u, 'PERSONAL')")
                .param("id", UUID.randomUUID()).param("u", p.owner.userId).update()
        }.hasStackTraceContaining("organization_one_personal_space_uq")
    }

    /** Alice has a personal space and is an administrator of Bob's company. Bob, the company's owner, tries everything. */
    @Test
    fun `nobody else reaches a personal space, not even the owner of a company its owner works for`() {
        val company = api.orgWithAccounts()
        val bob = company.owner
        val alice = api.signUp()
        api.addMember(bob, company.orgId, alice, "ADMINISTRATOR")
        val p = api.personal(alice)
        val expense = api.declare(p, p.cash, -12_500, "Marché").also { assertThat(it.status).isEqualTo(201) }
        val income = api.declare(p, p.momo, 80_000, "Salaire").also { assertThat(it.status).isEqualTo(201) }
        val declaration = api.post("${p.path}/accounts/${p.cash}/balance-declarations",
            mapOf("balanceMinor" to 20_000, "asOfDate" to LocalDate.now().minusDays(3).toString()), alice.accessToken).also { assertThat(it.status).isEqualTo(201) }
        val transfer = api.post("${p.path}/transfers", mapOf("fromAccountId" to p.momo, "toAccountId" to p.cash, "amountMinor" to 10_000,
            "bookingDate" to LocalDate.now().minusDays(1).toString()), alice.accessToken).also { assertThat(it.status).isEqualTo(201) }
        val bobKey = api.post("/api/v1/organizations/${company.orgId}/api-keys", mapOf("name" to "ERP", "scopes" to listOf("TRANSACTION_READ", "SOURCE_READ")), bob.accessToken)
            .also { assertThat(it.status).isEqualTo(201) }.text("secret")

        val before = snapshot(p.spaceId)
        val leaks = mutableListOf<String>()
        fun expect404(label: String, r: com.fincore.support.Resp) { if (r.status != 404) leaks += "$label -> ${r.status} ${r.raw.take(100)}" }

        val probes = personalProbes(p.path, p, expense.id(), declaration.id(), transfer.id())
        probes.forEach { (m, path, body) -> expect404("Bob $m $path", api.call(m, path, body, bob.accessToken, ifMatch(0))) }
        probes.filter { it.first == "GET" }.forEach { (_, path, _) -> expect404("Bob's key GET $path", api.call("GET", path, null, bobKey)) }

        // Bob opens his own space and aims at Alice's resources from there (IDOR).
        val bobSpace = api.personal(bob)
        personalProbes(bobSpace.path, p, expense.id(), declaration.id(), transfer.id())
            .filter { (_, path, _) -> path.split('/').any { it.length == 36 && it != bobSpace.spaceId.toString() } }
            .forEach { (m, path, body) -> expect404("Bob IDOR $m $path", api.call(m, path, body, bob.accessToken, ifMatch(0))) }
        expect404("Bob links Alice's legs", api.post("${bobSpace.path}/transfers/links",
            mapOf("outgoingTransactionId" to expense.id(), "incomingTransactionId" to income.id()), bob.accessToken))
        expect404("Bob declares on Alice's account", api.post("${bobSpace.path}/transactions/declared",
            mapOf("accountId" to p.cash, "bookingDate" to LocalDate.now().toString(), "amountMinor" to -1, "description" to "Intrusion"), bob.accessToken))
        expect404("Bob moves money to Alice's account", api.post("${bobSpace.path}/transfers",
            mapOf("fromAccountId" to bobSpace.cash, "toAccountId" to p.cash, "amountMinor" to 1, "bookingDate" to LocalDate.now().toString()), bob.accessToken))
        assertThat(leaks).isEmpty()
        assertThat(snapshot(p.spaceId)).isEqualTo(before)

        // The company sees none of it: no personal operation in its registry, no personal event in its audit trail.
        val companyTx = api.get("/api/v1/organizations/${company.orgId}/transactions", bob.accessToken)
        assertThat(companyTx.json("items").items().map { it.get("id").asString() }).doesNotContain(expense.text("id"), income.text("id"))
        val companyAudit = api.get("/api/v1/organizations/${company.orgId}/audit/events", bob.accessToken)
        assertThat(companyAudit.raw).doesNotContain(p.spaceId.toString()).doesNotContain("transaction.recorded")

        // Personal features do not exist in the company either, for its owner or its administrator.
        for (token in listOf(bob.accessToken, alice.accessToken)) {
            val c = "/api/v1/organizations/${company.orgId}"
            listOf(
                api.post("$c/transactions/declared", mapOf("accountId" to company.bankAccountId, "bookingDate" to "2026-11-02", "amountMinor" to 100, "description" to "x"), token),
                api.get("$c/balances", token), api.get("$c/personal-overview", token), api.get("$c/balance-declarations", token),
                api.post("$c/transfers", mapOf("fromAccountId" to company.bankAccountId, "toAccountId" to company.booksAccountId, "amountMinor" to 1, "bookingDate" to "2026-11-02"), token),
                api.post("$c/accounts/${company.bankAccountId}/balance-declarations", mapOf("balanceMinor" to 1, "asOfDate" to "2026-11-02"), token),
            ).forEach { assertThat("${it.status} ${it.code}").isEqualTo("403 NOT_AVAILABLE_FOR_SPACE_KIND") }
        }
        // Alice still works in the company as before.
        assertThat(api.get("/api/v1/organizations/${company.orgId}/transactions", alice.accessToken).status).isEqualTo(200)
    }

    @Test
    fun `row-level security hides a personal space from every other tenant`() {
        val p = api.personal()
        api.declare(p, p.cash, -5_000).also { assertThat(it.status).isEqualTo(201) }
        api.post("${p.path}/accounts/${p.cash}/balance-declarations", mapOf("balanceMinor" to 1_000, "asOfDate" to LocalDate.now().minusDays(2).toString()), p.owner.accessToken)
        api.post("${p.path}/transfers", mapOf("fromAccountId" to p.cash, "toAccountId" to p.momo, "amountMinor" to 500, "bookingDate" to LocalDate.now().toString()), p.owner.accessToken)
            .also { assertThat(it.status).isEqualTo(201) }
        val other = api.personal()
        val seen = tx.execute { status ->
            status.setRollbackOnly()
            jdbc.sql("SELECT set_config('app.org_id', :o, true)").param("o", other.spaceId.toString()).query(String::class.java).single()
            jdbc.sql("SET LOCAL ROLE fincore_app").update()
            listOf("financial_transaction", "balance_declaration", "transfer", "financial_account", "transaction_category").associateWith { t ->
                jdbc.sql("SELECT count(*) FROM $t WHERE organization_id = :o").param("o", p.spaceId).query(Long::class.java).single()
            }
        }
        assertThat(seen!!.values).allMatch { it == 0L }
        assertThat(count("SELECT count(*) FROM transfer WHERE organization_id = :i", p.spaceId)).isEqualTo(1)
        assertThatThrownBy {
            tx.execute { status ->
                status.setRollbackOnly()
                jdbc.sql("SELECT set_config('app.org_id', :o, true)").param("o", other.spaceId.toString()).query(String::class.java).single()
                jdbc.sql("SET LOCAL ROLE fincore_app").update()
                jdbc.sql("INSERT INTO balance_declaration (id, organization_id, account_id, balance_minor, currency, as_of_date, declared_by) VALUES (:id, :o, :a, 1, 'XOF', current_date, :u)")
                    .param("id", UUID.randomUUID()).param("o", p.spaceId).param("a", p.cash).param("u", other.owner.userId).update()
            }
        }.hasStackTraceContaining("row-level security")
    }

    @Test
    fun `closing the account erases the personal space through the purge path only, and is not blocked by it`() {
        val p = api.personal()
        val tx1 = api.declare(p, p.cash, -7_500, "Taxi").id()
        api.importCsv(p.asOrg(), p.bank, "Date;Libelle;Montant;Reference\n02/11/2026;Virement salaire;150 000;S-${UUID.randomUUID().toString().take(8)}\n")
            .also { assertThat(it.status).isEqualTo(202) }
        outbox.drain()
        api.post("${p.path}/accounts/${p.cash}/balance-declarations", mapOf("balanceMinor" to 3_000, "asOfDate" to LocalDate.now().minusDays(2).toString()), p.owner.accessToken)
        api.post("${p.path}/transfers", mapOf("fromAccountId" to p.momo, "toAccountId" to p.cash, "amountMinor" to 2_000, "bookingDate" to LocalDate.now().toString()), p.owner.accessToken)

        // Nothing but the purge can delete: not the schema owner directly, not the runtime login even with the marker set.
        assertThatThrownBy { adminJdbc.sql("DELETE FROM financial_transaction WHERE id = :i").param("i", tx1).update() }.hasStackTraceContaining("cannot be deleted")
        assertThatThrownBy {
            tx.execute {
                jdbc.sql("SELECT set_config('koraya.purging_space', :o, true)").param("o", p.spaceId.toString()).query(String::class.java).single()
                jdbc.sql("DELETE FROM financial_transaction WHERE id = :i").param("i", tx1).update()
            }
        }.hasStackTraceContaining("cannot be deleted")
        val company = api.orgWithAccounts()
        assertThatThrownBy {
            tx.execute { jdbc.sql("SELECT purge_personal_space(:o)").param("o", company.orgId).query { _, _ -> 1 }.list() }
        }.hasStackTraceContaining("only a personal space")
        // A living person's space is never purged: the account must already be closed (same transaction as closure).
        assertThatThrownBy {
            tx.execute { jdbc.sql("SELECT purge_personal_space(:o)").param("o", p.spaceId).query { _, _ -> 1 }.list() }
        }.hasStackTraceContaining("only when its owner's account is closed")
        assertThat(count("SELECT count(*) FROM financial_transaction WHERE organization_id = :i", p.spaceId)).isEqualTo(4)
        assertThatThrownBy {
            tx.execute {
                jdbc.sql("SELECT set_config('app.org_id', :o, true)").param("o", p.spaceId.toString()).query(String::class.java).single()
                jdbc.sql("SET LOCAL ROLE fincore_app").update()
                jdbc.sql("SELECT purge_personal_space(:o)").param("o", p.spaceId).query { _, _ -> 1 }.list()
            }
        }.hasStackTraceContaining("permission denied")

        val export = api.get("/api/v1/me/data-export", p.owner.accessToken)
        assertThat(export.status).isEqualTo(200)
        assertThat(export.json("personalSpace.accounts").size()).isEqualTo(3)
        assertThat(export.json("personalSpace.transactions").size()).isEqualTo(4)
        assertThat(export.json("personalSpace.balanceDeclarations").size()).isEqualTo(1)
        assertThat(export.json("personalSpace.transfers").size()).isEqualTo(1)

        close(p.owner).also { assertThat(it.status).`as`(it.raw).isEqualTo(200) }
        for (t in listOf("financial_transaction", "balance_declaration", "transfer", "financial_account", "financial_source", "transaction_category", "import_job", "organization_member")) {
            assertThat(count("SELECT count(*) FROM $t WHERE organization_id = :i", p.spaceId)).`as`(t).isZero()
        }
        assertThat(count("SELECT count(*) FROM organization WHERE id = :i", p.spaceId)).isZero()
        assertThat(count("SELECT count(*) FROM audit_event WHERE organization_id = :i AND action = 'personal_space.erased'", p.spaceId)).isEqualTo(1)

        // Unchanged for companies: the sole owner of one still cannot close.
        val soleOwner = api.orgWithAccounts().owner
        api.openPersonalSpace(soleOwner)
        assertThat(close(soleOwner).let { it.status to it.code }).isEqualTo(422 to "LAST_OWNER")
    }

    private fun close(s: Session) = api.post("/api/v1/me/close", mapOf("password" to s.password, "confirmation" to "FERMER MON COMPTE"), s.accessToken)

    private fun snapshot(space: UUID): Map<String, Any?> = mapOf(
        "transactions" to adminJdbc.sql("SELECT string_agg(id::text || amount_minor || version || coalesce(excluded_at::text, ''), ',' ORDER BY id) FROM financial_transaction WHERE organization_id = :i")
            .param("i", space).query(String::class.java).single(),
        "declarations" to adminJdbc.sql("SELECT string_agg(id::text || coalesce(withdrawn_at::text, ''), ',' ORDER BY id) FROM balance_declaration WHERE organization_id = :i")
            .param("i", space).query(String::class.java).single(),
        "transfers" to count("SELECT count(*) FROM transfer WHERE organization_id = :i", space),
        "members" to count("SELECT count(*) FROM organization_member WHERE organization_id = :i", space),
        "accounts" to count("SELECT count(*) FROM financial_account WHERE organization_id = :i AND archived_at IS NULL", space),
    )

    /** Every personal endpoint, on space path [base], targeting the resources of [v]. */
    private fun personalProbes(base: String, v: PersonalFixture, tx: UUID, declaration: UUID, transfer: UUID): List<Triple<String, String, Any?>> {
        val today = LocalDate.now().toString()
        return listOf(
            Triple("GET", base, null), Triple("GET", "$base/accounts", null), Triple("GET", "$base/sources", null),
            Triple("GET", "$base/transactions", null), Triple("GET", "$base/transactions/$tx", null), Triple("GET", "$base/transactions/summary", null),
            Triple("GET", "$base/balances", null), Triple("GET", "$base/personal-overview", null), Triple("GET", "$base/transfers", null),
            Triple("GET", "$base/balance-declarations", null), Triple("GET", "$base/categories", null), Triple("GET", "$base/audit/events", null),
            Triple("POST", "$base/transactions/declared", mapOf("accountId" to v.cash, "bookingDate" to today, "amountMinor" to -1, "description" to "Intrusion")),
            Triple("PATCH", "$base/transactions/$tx/declared", mapOf("amountMinor" to -1, "reason" to "Intrusion")),
            Triple("PUT", "$base/transactions/$tx/exclusion", mapOf("reason" to "Intrusion")),
            Triple("DELETE", "$base/transactions/$tx/exclusion", null),
            Triple("POST", "$base/transactions/$tx/corrections", mapOf("bookingDate" to today, "amountMinor" to -1, "description" to "x", "reason" to "Intrusion")),
            Triple("PATCH", "$base/transactions/$tx/category", mapOf("categoryId" to null, "version" to 0)),
            Triple("POST", "$base/transactions/$tx/comments", mapOf("body" to "Intrusion")),
            Triple("POST", "$base/transfers", mapOf("fromAccountId" to v.cash, "toAccountId" to v.momo, "amountMinor" to 1, "bookingDate" to today)),
            Triple("DELETE", "$base/transfers/$transfer", null),
            Triple("POST", "$base/accounts/${v.cash}/balance-declarations", mapOf("balanceMinor" to 1, "asOfDate" to today)),
            Triple("POST", "$base/balance-declarations/$declaration/withdrawal", null),
            Triple("PATCH", "$base/accounts/${v.cash}", mapOf("name" to "Intrusion")),
            Triple("DELETE", "$base/accounts/${v.cash}", null),
        )
    }
}
