package com.fincore.shared

import com.fincore.support.IntegrationTest
import com.fincore.support.OrgFixture
import com.fincore.support.TestDatabase
import com.fincore.support.importCsv
import com.fincore.support.items
import com.fincore.support.orgWithAccounts
import com.sun.net.httpserver.HttpServer
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.BeforeAll
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestInstance
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.transaction.support.TransactionTemplate
import java.net.InetAddress
import java.net.InetSocketAddress
import java.util.UUID
import java.util.concurrent.Callable
import java.util.concurrent.Executors

/**
 * Systematic tenant isolation (docs/security/TENANT_ISOLATION.md). Two organizations are filled with data in every
 * feature; organization A then attacks organization B at three levels:
 *  - catalog: every table carrying tenant data is under row-level security, with no table left unclassified;
 *  - database: as the tenant role of A, every row of B is invisible, unmodifiable, undeletable and cannot be
 *    created or moved in; without a tenant the role sees and writes nothing (fail closed);
 *  - API: every tenant endpoint answers 404 to A for B's organization path, and for B's resource ids under A's
 *    path (IDOR), with sessions and with API keys; B's data is unchanged afterwards.
 * Concurrency: interleaved requests of both tenants on the shared pool never see each other's rows.
 */
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class TenantIsolationIT : IntegrationTest() {
    @Autowired lateinit var tx: TransactionTemplate
    @Autowired lateinit var centre: com.fincore.notifications.NotificationCentre

    private val receiver = HttpServer.create(InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0).apply {
        createContext("/hook") { ex -> ex.requestBody.readAllBytes(); ex.sendResponseHeaders(200, -1); ex.close() }
        start()
    }

    /** Ids of one row per feature, read from the database after the API calls created them. */
    inner class Tenant(val fx: OrgFixture) {
        val org get() = fx.orgId
        val token get() = fx.owner.accessToken
        val base get() = "/api/v1/organizations/$org"
        lateinit var apiKeySecret: String
        private val ids = mutableMapOf<String, UUID>()
        operator fun get(table: String): UUID = ids.getOrPut(table) {
            adminJdbc.sql("SELECT id FROM $table WHERE organization_id = :o ORDER BY id LIMIT 1").param("o", org)
                .query(UUID::class.java).optional().orElseThrow { IllegalStateException("no $table row for $org") }
        }
        fun firstMatch(status: String): UUID = adminJdbc.sql("SELECT id FROM reconciliation_match WHERE organization_id = :o AND status = :s LIMIT 1")
            .param("o", org).param("s", status).query(UUID::class.java).single()
    }

    private lateinit var a: Tenant
    private lateinit var b: Tenant

    @BeforeAll
    fun seed() {
        a = seedTenant()
        b = seedTenant()
    }

    @AfterAll
    fun stop() = receiver.stop(0)

    private fun seedTenant(): Tenant {
        val t = Tenant(api.orgWithAccounts())
        fun ok(r: com.fincore.support.Resp, vararg expected: Int) = check(r.status in expected) { "${r.status} ${r.raw}" }
        val ref = UUID.randomUUID().toString().take(8)
        ok(api.importCsv(t.fx, t.fx.bankAccountId, "Date;Libelle;Montant;Reference\n02/11/2026;Client;100 000;A-$ref\n03/11/2026;Fournisseur;-48 500;B-$ref\n04/11/2026;Frais;-2 500;C-$ref\n"), 202)
        ok(api.importCsv(t.fx, t.fx.booksAccountId, "Date;Libelle;Montant;Reference\n02/11/2026;Client;100 000;A-$ref\n03/11/2026;Fournisseur;-48 000;B-$ref\n", fileName = "livre.csv"), 202)
        outbox.drain()
        ok(api.post("${t.base}/reconciliation/automatic",
            mapOf("statementAccountId" to t.fx.bankAccountId, "bookAccountId" to t.fx.booksAccountId, "from" to "2026-11-01", "to" to "2026-11-30"), t.token), 200)
        val category = api.post("${t.base}/categories", mapOf("name" to "Fournitures", "kind" to "EXPENSE"), t.token).also { ok(it, 201) }.text("id")
        ok(api.post("${t.base}/suppliers", mapOf("name" to "Papeterie $ref"), t.token), 201)
        ok(api.post("${t.base}/budgets", mapOf("name" to "Novembre", "categoryId" to category, "currency" to "XOF", "amount" to "100000",
            "periodStart" to "2026-11-01", "periodEnd" to "2026-11-30"), t.token), 201)
        val expense = api.post("${t.base}/expenses", mapOf("description" to "Ramettes", "amount" to "5000", "currency" to "XOF", "expenseDate" to "2026-11-03"), t.token)
            .also { ok(it, 201) }.text("id")
        ok(api.post("${t.base}/expenses/$expense/submit", null, t.token), 200)
        ok(api.post("${t.base}/transactions/${t["financial_transaction"]}/comments", mapOf("body" to "Vu"), t.token), 201)
        ok(api.post("${t.base}/members", mapOf("email" to api.uniqueEmail("invite"), "role" to "VIEWER"), t.token), 202)
        t.apiKeySecret = api.post("${t.base}/api-keys", mapOf("name" to "ERP", "scopes" to listOf("TRANSACTION_READ", "REPORT_READ")), t.token)
            .also { ok(it, 201) }.text("secret")
        val webhook = api.post("${t.base}/webhooks", mapOf("url" to "http://127.0.0.1:${receiver.address.port}/hook", "eventTypes" to listOf("import.completed")), t.token)
            .also { ok(it, 201) }.text("webhook.id")
        ok(api.post("${t.base}/webhooks/$webhook/ping", null, t.token), 200, 202)
        ok(api.post("${t.base}/first-steps/dismiss", null, t.token), 200)
        ok(api.put("${t.base}/month-review/2026-11", mapOf("acknowledgeOpenItems" to true), t.token), 200)
        ok(api.put("${t.base}/insight-feedback", mapOf("insight" to "MONTH_REVIEW", "period" to "2026-11", "useful" to true), t.token), 200)
        check(centre.remind(t.fx.owner.userId, t.org, com.fincore.notifications.NotificationKind.APPROVALS_WAITING, "seed:${t.org}"))
        outbox.drain()
        return t
    }

    // ---------------------------------------------------------------- catalog

    /** Tables without tenant data. Adding a table to the schema forces a decision here (RLS or justified exception). */
    private val globalTables = setOf(
        "flyway_schema_history", "app_user", "user_session", "access_token", "refresh_token", "mfa_challenge", "mfa_recovery_code",
        "one_time_token", "idempotency_record", "rate_limit_window", "mfa_totp_factor", "data_encryption_key",
        // Per person, like user_session (ADR-0023): a device token is tied to a session, not to an organization.
        "push_device",
        // Per person as well: a help centre request is about the product, not about an organization's books.
        "support_request",
        // Per person: what they agreed to and how they want to be reminded (ADR-0026).
        "usage_consent", "notification_preference",
        // No organization id: keyed hashes only, closed to the tenant role. Flags: one setting for the whole platform.
        "product_event", "feature_flag",
    )

    private fun tables(where: String): List<String> = adminJdbc.sql(
        "SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r' AND $where ORDER BY 1",
    ).query(String::class.java).list().filterNotNull()

    private val rlsTables by lazy { tables("c.relrowsecurity") }
    private val tenantColumnTables by lazy {
        tables("EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname = 'organization_id' AND NOT a.attisdropped)")
    }

    @Test
    fun `every table is either under row-level security with tenant and system policies or explicitly global`() {
        val unclassified = tables("NOT c.relrowsecurity") - globalTables
        assertThat(unclassified).`as`("tables without RLS that are not declared global").isEmpty()
        assertThat(tenantColumnTables - rlsTables.toSet()).`as`("tables with organization_id but no RLS").isEmpty()

        val policies = adminJdbc.sql("SELECT tablename, policyname, roles::text FROM pg_policies WHERE schemaname = 'public'")
            .query { rs, _ -> Triple(rs.getString(1), rs.getString(2), rs.getString(3)) }.list()
        for (t in rlsTables) {
            assertThat(policies.filter { it.first == t && it.third.contains("fincore_app") }).`as`("tenant policy on $t").isNotEmpty()
            assertThat(policies.filter { it.first == t && it.third.contains("fincore_system") }).`as`("system policy on $t").isNotEmpty()
        }
        // Not vacuous: the seeded data reaches most tenant tables.
        val seeded = tenantColumnTables.filter { t ->
            adminJdbc.sql("SELECT count(*) FROM $t WHERE organization_id = :o").param("o", b.org).query(Long::class.java).single()!! > 0
        }
        assertThat(seeded).`as`("tenant tables holding B's data").contains(
            "financial_account", "financial_source", "import_job", "financial_transaction", "transaction_comment", "reconciliation_run",
            "reconciliation_match", "reconciliation_exception", "transaction_category", "supplier", "expense", "budget",
            "organization_invitation", "organization_member", "api_key", "webhook_endpoint", "webhook_delivery", "audit_event",
        )
    }

    // ---------------------------------------------------------------- database

    private fun <T> asTenant(org: UUID?, block: () -> T): T? = tx.execute { status ->
        status.setRollbackOnly()
        if (org != null) jdbc.sql("SELECT set_config('app.org_id', :o, true)").param("o", org.toString()).query(String::class.java).single()
        jdbc.sql("SET LOCAL ROLE fincore_app").update()
        block()
    }

    /** Tables a tenant may append to but never read back (the outbox: only workers read it). */
    private val appendOnlyForTenant = setOf("outbox_event")

    private fun count(sql: String, org: UUID) = jdbc.sql(sql).param("o", org).query(Long::class.java).single()!!

    @Test
    fun `as tenant A, rows of B in every table are invisible, unmodifiable and undeletable`() {
        for (t in tenantColumnTables) {
            if (t in appendOnlyForTenant) {
                assertThatThrownBy { asTenant(a.org) { count("SELECT count(*) FROM $t WHERE organization_id = :o", b.org) } }
                    .`as`("$t is write-only for tenants").rootCause().hasMessageContaining("permission denied")
                continue
            }
            asTenant(a.org) {
                assertThat(count("SELECT count(*) FROM $t WHERE organization_id = :o", b.org)).`as`("$t: B rows visible to A").isZero()
                assertThat(count("SELECT count(*) FROM $t WHERE organization_id <> :o", a.org)).`as`("$t: foreign rows visible to A").isZero()
            }
            if (t == "audit_event") continue // no UPDATE/DELETE right at all, asserted below
            asTenant(a.org) {
                assertThat(jdbc.sql("UPDATE $t SET organization_id = organization_id WHERE organization_id = :o").param("o", b.org).update()).`as`("$t update").isZero()
                assertThat(jdbc.sql("DELETE FROM $t WHERE organization_id = :o").param("o", b.org).update()).`as`("$t delete").isZero()
            }
        }
        assertThatThrownBy { asTenant(a.org) { jdbc.sql("DELETE FROM audit_event WHERE organization_id = :o").param("o", a.org).update() } }
            .rootCause().hasMessageContaining("permission denied")
        // Original import files have no organization column: reachable only through a visible import job.
        asTenant(a.org) {
            assertThat(count("SELECT count(*) FROM import_file f JOIN import_job j ON j.id = f.import_job_id WHERE j.organization_id = :o", b.org)).isZero()
            assertThat(jdbc.sql("SELECT count(*) FROM import_file").query(Long::class.java).single()).isEqualTo(
                count("SELECT count(*) FROM import_job WHERE organization_id = :o AND id IN (SELECT import_job_id FROM import_file)", a.org))
        }
        assertThat(TestDatabase.admin.sql("SELECT count(*) FROM import_file f JOIN import_job j ON j.id = f.import_job_id WHERE j.organization_id = :o")
            .param("o", b.org).query(Long::class.java).single()).isPositive()
    }

    /** Copies one existing row of [owner] as JSON, with a fresh id, to try inserting it from another context. */
    private fun rowOf(table: String, owner: UUID): String? = adminJdbc.sql(
        "SELECT jsonb_set(to_jsonb(t), '{id}', CASE WHEN jsonb_typeof(to_jsonb(t)->'id') = 'number' THEN to_jsonb(9000000000000 + (random() * 1e9)::bigint) " +
            "ELSE to_jsonb(gen_random_uuid()) END)::text FROM $table t WHERE organization_id = :o LIMIT 1",
    ).param("o", owner).query(String::class.java).optional().orElse(null)

    @Test
    fun `as tenant A, rows cannot be created in B nor moved from A to B in any table`() {
        for (t in tenantColumnTables) {
            val bRow = rowOf(t, b.org) ?: continue
            assertThatThrownBy {
                asTenant(a.org) { jdbc.sql("INSERT INTO $t SELECT * FROM jsonb_populate_record(NULL::$t, :r::jsonb)").param("r", bRow).update() }
            }.`as`("$t insert into B").rootCause().hasMessageContaining("row-level security")
            if (t == "audit_event" || t in appendOnlyForTenant || rowOf(t, a.org) == null) continue
            assertThatThrownBy {
                asTenant(a.org) { jdbc.sql("UPDATE $t SET organization_id = :b WHERE organization_id = :o").param("b", b.org).param("o", a.org).update() }
            }.`as`("$t move A to B").isInstanceOf(Exception::class.java)
        }
    }

    @Test
    fun `without a tenant the tenant role sees nothing and writes nothing (fail closed)`() {
        for (t in rlsTables - appendOnlyForTenant) asTenant(null) {
            assertThat(jdbc.sql("SELECT count(*) FROM $t").query(Long::class.java).single()).`as`(t).isZero()
        }
        for (t in tenantColumnTables) {
            val row = rowOf(t, a.org) ?: continue
            assertThatThrownBy { asTenant(null) { jdbc.sql("INSERT INTO $t SELECT * FROM jsonb_populate_record(NULL::$t, :r::jsonb)").param("r", row).update() } }
                .`as`(t).rootCause().hasMessageContaining("row-level security")
        }
    }

    @Test
    fun `background work keeps tenant ownership consistent`() {
        val crossDeliveries = adminJdbc.sql(
            "SELECT count(*) FROM webhook_delivery d JOIN webhook_endpoint e ON e.id = d.endpoint_id WHERE d.organization_id <> e.organization_id",
        ).query(Long::class.java).single()
        assertThat(crossDeliveries).`as`("deliveries sent to another tenant's endpoint").isZero()
        val crossTransactions = adminJdbc.sql(
            "SELECT count(*) FROM financial_transaction t JOIN financial_account a ON a.id = t.account_id WHERE t.organization_id <> a.organization_id",
        ).query(Long::class.java).single()
        assertThat(crossTransactions).`as`("transactions filed under another tenant's account").isZero()
        val crossMatches = adminJdbc.sql(
            """SELECT count(*) FROM reconciliation_match m JOIN financial_transaction s ON s.id = m.statement_transaction_id
               JOIN financial_transaction k ON k.id = m.book_transaction_id
               WHERE s.organization_id <> m.organization_id OR k.organization_id <> m.organization_id""",
        ).query(Long::class.java).single()
        assertThat(crossMatches).`as`("matches pairing another tenant's transactions").isZero()
    }

    // ---------------------------------------------------------------- API

    private data class Probe(val method: String, val path: String, val body: Any? = null)

    /** Every tenant endpoint, with [o] the organization in the path and [v] the victim whose resources are targeted. */
    private fun probes(o: UUID, v: Tenant): List<Probe> {
        val p = "/api/v1/organizations/$o"
        val reason = mapOf("reason" to "Tentative inter-organisation", "note" to "Tentative inter-organisation", "version" to 0)
        return listOf(
            Probe("GET", "$p/features"), Probe("GET", "$p/first-steps"), Probe("POST", "$p/first-steps/dismiss"),
            Probe("GET", "$p/month-review?month=2026-11"), Probe("PUT", "$p/month-review/2026-10", mapOf("acknowledgeOpenItems" to true)),
            Probe("DELETE", "$p/month-review/2026-11"), Probe("GET", "$p/insight-feedback?insight=MONTH_REVIEW&period=2026-11"),
            Probe("PUT", "$p/insight-feedback", mapOf("insight" to "MONTH_REVIEW", "period" to "2026-11", "useful" to false)),
            Probe("GET", "$p/imports/suggested-mapping?accountId=${v.fx.bankAccountId}"),
            Probe("GET", p), Probe("PATCH", p, mapOf("version" to 0, "legalName" to "Pirate SARL")), Probe("GET", "$p/history"),
            Probe("GET", "$p/members"), Probe("GET", "$p/invitations"),
            Probe("POST", "$p/members", mapOf("email" to "pirate@example.test", "role" to "VIEWER")),
            Probe("PUT", "$p/members/${v.fx.owner.userId}/role", mapOf("role" to "VIEWER")), Probe("DELETE", "$p/members/${v.fx.owner.userId}"),
            Probe("DELETE", "$p/invitations/${v["organization_invitation"]}"),
            Probe("GET", "$p/sources"), Probe("GET", "$p/accounts"),
            Probe("POST", "$p/accounts", mapOf("sourceId" to v["financial_source"], "name" to "Pirate", "currency" to "XOF")),
            Probe("GET", "$p/imports"), Probe("GET", "$p/imports/${v["import_job"]}"), Probe("GET", "$p/imports/${v["import_job"]}/errors"),
            Probe("POST", "$p/imports/${v["import_job"]}/retry"),
            Probe("GET", "$p/transactions"), Probe("GET", "$p/transactions/summary"), Probe("GET", "$p/transactions/export"),
            Probe("GET", "$p/transactions/${v["financial_transaction"]}"),
            Probe("PATCH", "$p/transactions/${v["financial_transaction"]}/reference", mapOf("reference" to "PIRATE", "version" to 0)),
            Probe("PATCH", "$p/transactions/${v["financial_transaction"]}/category", mapOf("categoryId" to v["transaction_category"], "version" to 0)),
            Probe("POST", "$p/transactions/${v["financial_transaction"]}/comments", mapOf("body" to "pirate")),
            Probe("GET", "$p/categories"),
            Probe("GET", "$p/reconciliation/matches"), Probe("GET", "$p/reconciliation/matches/${v["reconciliation_match"]}"),
            Probe("GET", "$p/reconciliation/exceptions"), Probe("GET", "$p/reconciliation/runs/${v["reconciliation_run"]}"),
            Probe("POST", "$p/reconciliation/matches/${v.firstMatch("PROPOSED")}/approve", reason),
            Probe("POST", "$p/reconciliation/matches/${v.firstMatch("PROPOSED")}/reject", reason),
            Probe("POST", "$p/reconciliation/matches/${v.firstMatch("CONFIRMED")}/reverse", reason),
            Probe("POST", "$p/reconciliation/exceptions/${v["reconciliation_exception"]}/resolve", reason),
            Probe("GET", "$p/suppliers"), Probe("GET", "$p/suppliers/${v["supplier"]}"),
            Probe("PATCH", "$p/suppliers/${v["supplier"]}", mapOf("name" to "Pirate")), Probe("DELETE", "$p/suppliers/${v["supplier"]}"),
            Probe("GET", "$p/expenses"), Probe("GET", "$p/expenses/${v["expense"]}"),
            Probe("PATCH", "$p/expenses/${v["expense"]}", mapOf("description" to "Pirate")),
            Probe("POST", "$p/expenses/${v["expense"]}/approve"), Probe("POST", "$p/expenses/${v["expense"]}/reject", reason),
            Probe("POST", "$p/expenses/${v["expense"]}/cancel", reason),
            Probe("POST", "$p/expenses/${v["expense"]}/payment", mapOf("paidOn" to "2026-11-05")),
            Probe("GET", "$p/budgets"), Probe("GET", "$p/budgets/${v["budget"]}"), Probe("DELETE", "$p/budgets/${v["budget"]}"),
            Probe("GET", "$p/reports/cash-flow?from=2026-11-01&to=2026-11-30"),
            Probe("GET", "$p/reports/expenses-by-category?from=2026-11-01&to=2026-11-30"),
            Probe("GET", "$p/reports/revenue-by-category?from=2026-11-01&to=2026-11-30"),
            Probe("GET", "$p/reports/reconciliation?from=2026-11-01&to=2026-11-30"),
            Probe("GET", "$p/reports/cash-flow/export?from=2026-11-01&to=2026-11-30&format=CSV"),
            Probe("GET", "$p/audit/events"), Probe("GET", "$p/audit/events/${v["audit_event"]}"),
            Probe("GET", "$p/api-keys"), Probe("GET", "$p/api-keys/${v["api_key"]}"), Probe("DELETE", "$p/api-keys/${v["api_key"]}"),
            Probe("GET", "$p/webhooks"), Probe("GET", "$p/webhooks/${v["webhook_endpoint"]}"),
            Probe("PATCH", "$p/webhooks/${v["webhook_endpoint"]}", mapOf("status" to "DISABLED")),
            Probe("GET", "$p/webhooks/${v["webhook_endpoint"]}/deliveries"),
            Probe("POST", "$p/webhooks/${v["webhook_endpoint"]}/deliveries/${v["webhook_delivery"]}/redeliver"),
            Probe("POST", "$p/webhooks/${v["webhook_endpoint"]}/ping"), Probe("POST", "$p/webhooks/${v["webhook_endpoint"]}/rotate-secret"),
            Probe("DELETE", "$p/webhooks/${v["webhook_endpoint"]}"),
        )
    }

    private fun send(probe: Probe, token: String) =
        api.call(probe.method, probe.path, probe.body, token, if (probe.method in setOf("PATCH", "DELETE", "PUT")) mapOf("If-Match" to "\"0\"") else emptyMap())

    private fun snapshot(t: Tenant): Map<String, Any?> = mapOf(
        "org" to adminJdbc.sql("SELECT legal_name || version FROM organization WHERE id = :o").param("o", t.org).query(String::class.java).single(),
        "members" to count("SELECT count(*) FROM organization_member WHERE organization_id = :o AND status = 'ACTIVE'", t.org),
        "expense" to adminJdbc.sql("SELECT status || version FROM expense WHERE id = :i").param("i", t["expense"]).query(String::class.java).single(),
        "supplier" to adminJdbc.sql("SELECT name || coalesce(archived_at::text, '') FROM supplier WHERE id = :i").param("i", t["supplier"]).query(String::class.java).single(),
        "matches" to adminJdbc.sql("SELECT string_agg(status, ',' ORDER BY id) FROM reconciliation_match WHERE organization_id = :o").param("o", t.org).query(String::class.java).single(),
        "exceptions" to count("SELECT count(*) FROM reconciliation_exception WHERE organization_id = :o AND status = 'OPEN'", t.org),
        "budgets" to count("SELECT count(*) FROM budget WHERE organization_id = :o AND archived_at IS NULL", t.org),
        "keys" to count("SELECT count(*) FROM api_key WHERE organization_id = :o AND revoked_at IS NULL", t.org),
        "webhooks" to adminJdbc.sql("SELECT string_agg(status, ',') FROM webhook_endpoint WHERE organization_id = :o").param("o", t.org).query(String::class.java).single(),
        "comments" to count("SELECT count(*) FROM transaction_comment WHERE organization_id = :o", t.org),
        "transactions" to adminJdbc.sql("SELECT string_agg(coalesce(internal_reference, '') || coalesce(category_id::text, '') || version, ',' ORDER BY id) FROM financial_transaction WHERE organization_id = :o")
            .param("o", t.org).query(String::class.java).single(),
    )

    @Test
    fun `every tenant endpoint answers 404 to another organization, by path and by resource id, and changes nothing`() {
        val before = snapshot(b)
        val leaks = mutableListOf<String>()
        val byPath = probes(b.org, b)
        val byId = probes(a.org, b).filter { p -> p.path.split('/', '?').any { it.length == 36 && it != a.org.toString() } }
        assertThat(byPath).`as`("probes by organization path").hasSizeGreaterThanOrEqualTo(60)
        assertThat(byId).`as`("probes by resource id").hasSizeGreaterThanOrEqualTo(30)
        // A on B's organization path.
        for (probe in byPath) send(probe, a.token).let { if (it.status != 404) leaks += "B path ${probe.method} ${probe.path} -> ${it.status}" }
        // A on its own path with B's resource ids (IDOR). Collection endpoints without an id are A's own data: skipped.
        for (probe in byId) {
            send(probe, a.token).let { if (it.status != 404) leaks += "IDOR ${probe.method} ${probe.path} -> ${it.status} ${it.raw.take(120)}" }
        }
        assertThat(leaks).isEmpty()
        assertThat(snapshot(b)).isEqualTo(before)
    }

    @Test
    fun `API keys are confined to their organization`() {
        for (probe in probes(b.org, b).filter { it.method == "GET" }) {
            assertThat(api.call("GET", probe.path, null, a.apiKeySecret).status).`as`(probe.path).isEqualTo(404)
        }
        // A's key on A's path with B's ids.
        assertThat(api.get("${a.base}/transactions/${b["financial_transaction"]}", a.apiKeySecret).status).isEqualTo(404)
        val own = api.get("${a.base}/transactions?size=100", a.apiKeySecret)
        assertThat(own.status).isEqualTo(200)
        assertThat(own.json("items").items().map { it.get("accountId").asString() }.toSet()).isSubsetOf(a.fx.bankAccountId.toString(), a.fx.booksAccountId.toString())
    }

    @Test
    fun `filters naming another tenant's account never return its data`() {
        val r = api.get("${a.base}/reports/cash-flow?from=2026-11-01&to=2026-11-30&accountId=${b.fx.bankAccountId}", a.token)
        assertThat(r.status).isIn(400, 404)
        val list = api.get("${a.base}/transactions?accountId=${b.fx.bankAccountId}", a.token)
        if (list.status == 200) assertThat(list.json("items").items()).isEmpty() else assertThat(list.status).isIn(400, 404)
    }

    @Test
    fun `interleaved requests of two tenants on the shared pool never see each other's rows`() {
        val pool = Executors.newFixedThreadPool(8)
        try {
            val tasks = (1..48).map { i ->
                val t = if (i % 2 == 0) a else b
                Callable {
                    val r = api.get("${t.base}/transactions?size=100", t.token)
                    check(r.status == 200) { r.raw }
                    r.json("items").items().map { it.get("accountId").asString() }.toSet() to setOf(t.fx.bankAccountId.toString(), t.fx.booksAccountId.toString())
                }
            }
            for (f in pool.invokeAll(tasks)) {
                val (seen, own) = f.get()
                assertThat(seen).isNotEmpty().isSubsetOf(own)
            }
        } finally {
            pool.shutdownNow()
        }
        // After tenant transactions the pooled connections are back to the runtime login, with no tenant set.
        repeat(10) {
            assertThat(jdbc.sql("SELECT current_user || '|' || coalesce(current_setting('app.org_id', true), '')").query(String::class.java).single())
                .isEqualTo("${TestDatabase.RUNTIME_USER}|")
        }
    }
}
