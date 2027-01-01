package com.fincore.perf

import com.fincore.support.IntegrationTest
import com.fincore.support.OrgFixture
import com.fincore.support.TestDatabase
import com.fincore.support.importCsv
import com.fincore.support.orgWithAccounts
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.transaction.support.TransactionTemplate
import java.io.File
import java.util.UUID
import java.util.concurrent.Callable
import java.util.concurrent.Executors

/**
 * Measurement, not a pass/fail benchmark: seeds synthetic volume, records query plans (as the RLS tenant role)
 * and in-process latencies to build/perf/report.md. Run with `./gradlew perfTest`; excluded from `build`.
 * Latencies are server-side through MockMvc (no network, no TLS), on the developer machine's Docker PostgreSQL.
 */
@Tag("perf")
class PerformanceIT : IntegrationTest() {
    @Autowired lateinit var tx: TransactionTemplate

    private val rowsPerOrg = (System.getProperty("perf.rows") ?: "500000").toInt()
    private val out = StringBuilder()
    private val owner get() = TestDatabase.admin

    private fun seed(fx: OrgFixture) {
        check(api.importCsv(fx, fx.bankAccountId, "Date;Libelle;Montant;Reference\n02/11/2026;Seed;1 000;S-${UUID.randomUUID()}\n").status == 202)
        outbox.drain()
        val job = jdbc.sql("SELECT id FROM import_job WHERE organization_id = :o").param("o", fx.orgId).query(UUID::class.java).single()
        val cats = (1..12).map { i ->
            UUID.randomUUID().also { jdbc.sql("INSERT INTO transaction_category (id, organization_id, name, kind) VALUES (:id, :o, :n, 'ANY')")
                .param("id", it).param("o", fx.orgId).param("n", "Cat $i").update() }
        }
        fill(fx, job, cats)
    }

    /**
     * Written as the schema owner, like a migration: the login of the application has a 60 s statement limit that one bulk
     * insert exceeds, and no right to ANALYZE (PostgreSQL then skips it with a warning, and plans the joins blind).
     * Everything measured afterwards goes through the application's own login.
     */
    private fun fill(fx: OrgFixture, job: UUID, cats: List<UUID>) {
        owner.sql(
            """
            INSERT INTO financial_transaction (id, organization_id, account_id, import_job_id, source_row_number, booking_date, amount_minor,
                currency, description, dedup_fingerprint, original_data, category_id)
            SELECT gen_random_uuid(), CAST(:o AS uuid), CASE WHEN i % 5 = 0 THEN :books ELSE :bank END, :job, i,
                   DATE '2024-01-01' + (i % 1065),
                   CASE WHEN i % 3 = 0 THEN (i % 900000) + 100 ELSE -((i % 250000) + 100) END,
                   'XOF', 'Operation client ' || (i % 20000) || ' ref ' || i,
                   md5(:o || i::text) || md5(i::text), '{}'::jsonb,
                   (ARRAY[${cats.joinToString { "'$it'::uuid" }}, NULL])[1 + i % 13]
            FROM generate_series(2, :n + 1) AS i
            """.trimIndent(),
        ).param("o", fx.orgId.toString()).param("books", fx.booksAccountId).param("bank", fx.bankAccountId).param("job", job).param("n", rowsPerOrg).update()
        owner.sql("ANALYZE financial_transaction").update()
        // Reconciliation history: ~60% of book entries confirmed against a statement line, ~10% proposed.
        owner.sql(
            """
            INSERT INTO reconciliation_match (id, organization_id, statement_transaction_id, book_transaction_id, level, confidence, status,
                                              amount_difference_minor, date_difference_days, decided_at)
            SELECT gen_random_uuid(), CAST(:o AS uuid), bank.id, books.id, 'EXACT', 100,
                   CASE WHEN (books.source_row_number / 5) % 10 < 6 THEN 'CONFIRMED' ELSE 'PROPOSED' END, 0, 0, now()
            FROM financial_transaction books
            JOIN financial_transaction bank ON bank.account_id = :bank AND bank.source_row_number = books.source_row_number + 1
            WHERE books.account_id = :books AND (books.source_row_number / 5) % 10 < 7
            """.trimIndent(),
        ).param("o", fx.orgId).param("books", fx.booksAccountId).param("bank", fx.bankAccountId).update()
    }

    private fun explain(title: String, org: UUID, sql: String, asTenant: Boolean = true) {
        val plan = tx.execute {
            if (asTenant) {
                jdbc.sql("SELECT set_config('app.org_id', :o, true)").param("o", org.toString()).query(String::class.java).single()
                jdbc.sql("SET LOCAL ROLE fincore_app").update()
            }
            jdbc.sql("EXPLAIN (ANALYZE, BUFFERS) $sql").query(String::class.java).list()
        }!!
        out.append("### $title\n\n```sql\n$sql\n```\n\n```\n").append(plan.joinToString("\n")).append("\n```\n\n")
    }

    private fun latency(title: String, token: String, path: String, runs: Int = 30): Long {
        repeat(3) { check(api.get(path, token).status == 200) { path } }
        val ms = (1..runs).map { val t = System.nanoTime(); check(api.get(path, token).status == 200); (System.nanoTime() - t) / 1_000_000.0 }.sorted()
        val p50 = ms[ms.size / 2]; val p95 = ms[(ms.size * 95 / 100).coerceAtMost(ms.size - 1)]
        val shown = path.substringAfter("/organizations/").substringAfter('/')
        out.append("| $title | `$shown` | ").append("%.1f | %.1f | %.1f |\n".format(p50, p95, ms.last()))
        return p95.toLong()
    }

    @Test
    fun `measure query plans and latencies on realistic volume`() {
        val a = api.orgWithAccounts()
        val b = api.orgWithAccounts()
        val seedStart = System.nanoTime()
        seed(a); seed(b)
        owner.sql("VACUUM ANALYZE financial_transaction").update()
        owner.sql("VACUUM ANALYZE reconciliation_match").update()
        val total = jdbc.sql("SELECT count(*) FROM financial_transaction").query(Long::class.java).single()
        val matches = jdbc.sql("SELECT count(*) FROM reconciliation_match").query(Long::class.java).single()
        out.append("# Performance measurements\n\n").append("Seeded $total transactions (2 organizations × $rowsPerOrg) and $matches reconciliation matches in %.1f s. PostgreSQL ".format((System.nanoTime() - seedStart) / 1e9))
            .append(jdbc.sql("SHOW server_version").query(String::class.java).single()).append(" (Testcontainers, default settings), JDK ${System.getProperty("java.version")}, ")
            .append("${Runtime.getRuntime().availableProcessors()} CPUs.\n\n")

        val base = "/api/v1/organizations/${a.orgId}"
        val token = a.owner.accessToken
        out.append("## Latency (in-process, ms)\n\n| Operation | Path | p50 | p95 | max |\n|---|---|---|---|---|\n")
        latency("List, first page", token, "$base/transactions?size=50")
        latency("List, date range + category", token, "$base/transactions?from=2025-03-01&to=2025-03-31&uncategorized=true&size=50")
        latency("List, page 200", token, "$base/transactions?page=200&size=50")
        latency("Text search", token, "$base/transactions?q=client%2012345&size=50")
        latency("Summary, one year", token, "$base/transactions/summary?from=2025-01-01&to=2025-12-31")
        latency("Cash flow, monthly, one year", token, "$base/reports/cash-flow?from=2025-01-01&to=2025-12-31&granularity=MONTH")
        latency("Cash flow, daily, one year", token, "$base/reports/cash-flow?from=2025-01-01&to=2025-12-31&granularity=DAY")
        latency("Expenses by category, one year", token, "$base/reports/expenses-by-category?from=2025-01-01&to=2025-12-31")
        latency("Reconciliation report", token, "$base/reports/reconciliation?from=2025-01-01&to=2025-12-31")

        // Concurrency: 16 workers, 400 mixed read requests.
        val paths = listOf("$base/transactions?size=50", "$base/transactions/summary?from=2025-06-01&to=2025-06-30", "$base/reports/cash-flow?from=2025-01-01&to=2025-12-31")
        val pool = Executors.newFixedThreadPool(16)
        val start = System.nanoTime()
        val statuses = (0 until 400).map { i -> pool.submit(Callable { api.get(paths[i % paths.size], token).status }) }.map { it.get() }
        val secs = (System.nanoTime() - start) / 1e9
        pool.shutdown()
        out.append("\n## Concurrency\n\n400 mixed reads (list, monthly summary, yearly cash flow) with 16 workers: %.1f s, %.0f req/s, statuses %s.\n\n"
            .format(secs, 400 / secs, statuses.groupingBy { it }.eachCount()))
        assertThat(statuses).allMatch { it == 200 }

        out.append("## Query plans (as role fincore_app, RLS active)\n\n")
        val tw = "FROM financial_transaction t JOIN financial_account a ON a.id = t.account_id WHERE t.organization_id = '${a.orgId}'"
        explain("List page (count)", a.orgId, "SELECT count(*) $tw")
        explain("List page (rows)", a.orgId, "SELECT t.* $tw ORDER BY t.booking_date DESC, t.id LIMIT 50")
        explain("Date range, uncategorized", a.orgId, "SELECT t.id $tw AND t.booking_date BETWEEN '2025-03-01' AND '2025-03-31' AND t.category_id IS NULL ORDER BY t.booking_date DESC, t.id LIMIT 50")
        explain("Text search (direct ILIKE, before V10)", a.orgId, "SELECT t.id $tw AND t.description ILIKE '%client 12345%' ORDER BY t.booking_date DESC, t.id LIMIT 50")
        explain("Text search through transaction_ids_matching (V10)", a.orgId, "SELECT t.id $tw AND t.id IN (SELECT transaction_ids_matching('%client 12345%')) ORDER BY t.booking_date DESC, t.id LIMIT 50")
        explain("Text search, owner role (no RLS) for comparison", a.orgId, "SELECT t.id $tw AND t.description ILIKE '%client 12345%' ORDER BY t.booking_date DESC, t.id LIMIT 50", asTenant = false)
        explain("Reconciliation status per account, one year (set + hash join)", a.orgId, """
            SELECT t.account_id, count(*) FILTER (WHERE st.reconciled), count(*) FILTER (WHERE st.pending)
            FROM financial_transaction t
            LEFT JOIN (
                SELECT tx, bool_or(status = 'CONFIRMED') AS reconciled, bool_or(status = 'PROPOSED') AS pending
                FROM (SELECT statement_transaction_id AS tx, status FROM reconciliation_match WHERE organization_id = '${a.orgId}' AND status IN ('CONFIRMED', 'PROPOSED')
                      UNION ALL
                      SELECT book_transaction_id, status FROM reconciliation_match WHERE organization_id = '${a.orgId}' AND status IN ('CONFIRMED', 'PROPOSED')) x
                GROUP BY tx
            ) st ON st.tx = t.id
            WHERE t.organization_id = '${a.orgId}' AND t.booking_date BETWEEN '2025-01-01' AND '2025-12-31'
            GROUP BY t.account_id""".trimIndent())
        explain("Yearly summary", a.orgId, "SELECT t.currency, count(*), sum(t.amount_minor) $tw AND t.booking_date BETWEEN '2025-01-01' AND '2025-12-31' GROUP BY t.currency")
        explain("Unfiltered query relying on RLS only", a.orgId, "SELECT count(*) FROM financial_transaction WHERE booking_date BETWEEN '2025-01-01' AND '2025-01-31'")

        File("build/perf").mkdirs()
        File("build/perf/report.md").writeText(out.toString())
        println("Performance report written to build/perf/report.md")
    }
}
