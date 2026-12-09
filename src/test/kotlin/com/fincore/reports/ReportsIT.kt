package com.fincore.reports

import com.fincore.support.IntegrationTest
import com.fincore.support.OrgFixture
import com.fincore.support.Resp
import com.fincore.support.Session
import com.fincore.support.importCsv
import com.fincore.support.items
import com.fincore.support.orgWithAccounts
import org.apache.poi.ss.usermodel.CellType
import org.apache.poi.xssf.usermodel.XSSFWorkbook
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders
import tools.jackson.databind.JsonNode
import java.io.ByteArrayInputStream
import java.util.UUID

class ReportsIT : IntegrationTest() {

    private val statementCsv = """
        Date;Libelle;Montant;Reference
        30/10/2026;Vente comptoir;40 000;R-1
        02/11/2026;Paiement client Kofi;150 000;INV-001
        03/11/2026;Achat fournitures bureau;-25 000;
        20/11/2026;Loyer novembre;-100 000;
        21/11/2026;Frais bancaires;-1 500;
        01/12/2026;Paiement client Ama;60 000;INV-002
    """.trimIndent()

    private val booksCsv = """
        Date;Libelle;Montant;Reference
        01/11/2026;Facture Kofi;150 000;INV-001
        04/11/2026;Fournitures bureau;-25 000;
    """.trimIndent()

    private fun setup(): OrgFixture {
        val fx = api.orgWithAccounts()
        check(api.importCsv(fx, fx.bankAccountId, statementCsv).status == 202)
        check(api.importCsv(fx, fx.booksAccountId, booksCsv, fileName = "grand-livre.csv").status == 202)
        outbox.drain()
        return fx
    }

    private fun base(fx: OrgFixture) = "/api/v1/organizations/${fx.orgId}"

    private fun txId(accountId: UUID, description: String): UUID =
        jdbc.sql("SELECT id FROM financial_transaction WHERE account_id = :a AND description = :d").param("a", accountId).param("d", description)
            .query(UUID::class.java).single()

    private fun category(fx: OrgFixture, name: String, kind: String): String {
        val r = api.post("${base(fx)}/categories", mapOf("name" to name, "kind" to kind), fx.owner.accessToken)
        check(r.status == 201) { r.raw }
        return r.text("id")
    }

    private fun categorize(fx: OrgFixture, tx: UUID, categoryId: String) =
        check(api.patch("${base(fx)}/transactions/$tx/category", mapOf("categoryId" to categoryId), fx.owner.accessToken).status == 200)

    private fun series(r: Resp, currency: String): JsonNode = r.json("currencies").items().single { it.get("currency").asString() == currency }
    private fun JsonNode.long(f: String) = get(f).asLong()

    // ---------------------------------------------------------------------------------------

    @Test
    fun `cash flow buckets cover the period, reconcile with the registry summary and exclude books by default`() {
        val fx = setup()
        val r = api.get("${base(fx)}/reports/cash-flow?from=2026-10-01&to=2026-12-31&granularity=MONTH", fx.owner.accessToken)
        assertThat(r.status).isEqualTo(200)
        assertThat(r.text("nature")).isEqualTo("IMPORTED_FLOWS_NOT_A_VERIFIED_BALANCE")
        assertThat(r.json("includeInternalBooks").asBoolean()).isFalse()
        val xof = series(r, "XOF")
        val buckets = xof.get("buckets").items()
        assertThat(buckets.map { it.get("periodStart").asString() to it.get("periodEnd").asString() })
            .containsExactly("2026-10-01" to "2026-10-31", "2026-11-01" to "2026-11-30", "2026-12-01" to "2026-12-31")
        assertThat(buckets.map { listOf(it.long("transactionCount"), it.long("inflowMinor"), it.long("outflowMinor"), it.long("netMinor")) })
            .containsExactly(listOf(1L, 40_000L, 0L, 40_000L), listOf(4L, 150_000L, -126_500L, 23_500L), listOf(1L, 60_000L, 0L, 60_000L))

        // Same scope through the registry summary: the bank account only (books are excluded by default).
        val summary = api.get("${base(fx)}/transactions/summary?from=2026-10-01&to=2026-12-31&accountId=${fx.bankAccountId}", fx.owner.accessToken)
            .json("byCurrency").items().single()
        val totals = xof.get("totals")
        assertThat(totals.long("transactionCount")).isEqualTo(summary.long("transactionCount")).isEqualTo(6)
        assertThat(totals.long("inflowMinor")).isEqualTo(summary.long("creditsMinor"))
        assertThat(totals.long("outflowMinor")).isEqualTo(summary.long("debitsMinor"))
        assertThat(totals.long("netMinor")).isEqualTo(summary.long("netFlowMinor")).isEqualTo(123_500)

        // With books included, the totals equal the unfiltered registry summary.
        val all = api.get("${base(fx)}/reports/cash-flow?from=2026-10-01&to=2026-12-31&includeInternalBooks=true", fx.owner.accessToken)
        val allSummary = api.get("${base(fx)}/transactions/summary?from=2026-10-01&to=2026-12-31", fx.owner.accessToken).json("byCurrency").items().single()
        assertThat(series(all, "XOF").get("totals").long("netMinor")).isEqualTo(allSummary.long("netFlowMinor")).isEqualTo(248_500)
        assertThat(series(all, "XOF").get("totals").long("transactionCount")).isEqualTo(8)

        // A named account is always reported, whatever its source type.
        val books = api.get("${base(fx)}/reports/cash-flow?from=2026-11-01&to=2026-11-30&accountId=${fx.booksAccountId}", fx.owner.accessToken)
        assertThat(series(books, "XOF").get("totals").long("netMinor")).isEqualTo(125_000)
        assertThat(books.json("includeInternalBooks").asBoolean()).isTrue()
    }

    @Test
    fun `daily and weekly buckets include empty periods and are clipped to the requested range`() {
        val fx = setup()
        val daily = api.get("${base(fx)}/reports/cash-flow?from=2026-11-01&to=2026-11-30&granularity=DAY", fx.owner.accessToken)
        val days = series(daily, "XOF").get("buckets").items()
        assertThat(days).hasSize(30)
        assertThat(days.count { it.long("transactionCount") == 0L }).isEqualTo(26)
        assertThat(days.single { it.get("periodStart").asString() == "2026-11-20" }.long("outflowMinor")).isEqualTo(-100_000)

        // 2026-11-04 is a Wednesday: ISO weeks start on Monday, the first bucket is clipped to 'from'.
        val weekly = api.get("${base(fx)}/reports/cash-flow?from=2026-11-04&to=2026-11-22&granularity=WEEK", fx.owner.accessToken)
        val weeks = series(weekly, "XOF").get("buckets").items()
        assertThat(weeks.map { it.get("periodStart").asString() to it.get("periodEnd").asString() })
            .containsExactly("2026-11-04" to "2026-11-08", "2026-11-09" to "2026-11-15", "2026-11-16" to "2026-11-22")
        assertThat(weeks.map { it.long("netMinor") }).containsExactly(0L, 0L, -101_500L)

        // No activity at all: no currency series rather than invented zero balances.
        val empty = api.get("${base(fx)}/reports/cash-flow?from=2025-01-01&to=2025-03-31", fx.owner.accessToken)
        assertThat(empty.json("currencies").size()).isZero()
    }

    @Test
    fun `currencies are reported separately and never added together`() {
        val fx = setup()
        val src = api.post("${base(fx)}/sources", mapOf("name" to "Banque Euro", "type" to "BANK"), fx.owner.accessToken)
        val eur = api.post("${base(fx)}/accounts", mapOf("sourceId" to src.text("id"), "name" to "Compte EUR", "currency" to "EUR"), fx.owner.accessToken)
        check(eur.status == 201) { eur.raw }
        val eurCsv = "Date;Libelle;Montant;Reference\n05/11/2026;Client Paris;1 234,56;FR-1\n06/11/2026;Frais SEPA;-0,99;\n"
        check(api.importCsv(fx, UUID.fromString(eur.text("id")), eurCsv, fileName = "eur.csv").status == 202)
        outbox.drain()

        val r = api.get("${base(fx)}/reports/cash-flow?from=2026-11-01&to=2026-11-30", fx.owner.accessToken)
        assertThat(r.json("currencies").items().map { it.get("currency").asString() }).containsExactly("EUR", "XOF")
        assertThat(series(r, "EUR").get("totals").long("netMinor")).isEqualTo(123_357)
        assertThat(series(r, "XOF").get("totals").long("netMinor")).isEqualTo(23_500)

        val onlyEur = api.get("${base(fx)}/reports/revenue-by-category?from=2026-11-01&to=2026-11-30&currency=eur", fx.owner.accessToken)
        assertThat(onlyEur.json("currencies").items().map { it.get("currency").asString() }).containsExactly("EUR")
    }

    @Test
    fun `expense and revenue breakdowns add up to the registry totals with an uncategorized line`() {
        val fx = setup()
        val rent = category(fx, "Loyer", "EXPENSE")
        val supplies = category(fx, "Fournitures", "EXPENSE")
        val sales = category(fx, "Ventes", "INCOME")
        categorize(fx, txId(fx.bankAccountId, "Loyer novembre"), rent)
        categorize(fx, txId(fx.bankAccountId, "Achat fournitures bureau"), supplies)
        categorize(fx, txId(fx.bankAccountId, "Paiement client Kofi"), sales)
        categorize(fx, txId(fx.bankAccountId, "Paiement client Ama"), sales)

        val exp = api.get("${base(fx)}/reports/expenses-by-category?from=2026-10-01&to=2026-12-31", fx.owner.accessToken)
        assertThat(exp.status).isEqualTo(200)
        assertThat(exp.text("basis")).isEqualTo("IMPORTED_DEBITS")
        val xof = series(exp, "XOF")
        val lines = xof.get("categories").items()
        assertThat(lines.map { (it.get("categoryName")?.asString() ?: "-") to it.long("amountMinor") })
            .containsExactly("Loyer" to 100_000L, "Fournitures" to 25_000L, "-" to 1_500L)
        assertThat(lines.last().get("uncategorized").asBoolean()).isTrue()
        assertThat(lines.map { it.get("shareBasisPoints").asInt() }).containsExactly(7905, 1976, 119)
        val debits = api.get("${base(fx)}/transactions/summary?from=2026-10-01&to=2026-12-31&accountId=${fx.bankAccountId}", fx.owner.accessToken)
            .json("byCurrency").items().single().long("debitsMinor")
        assertThat(xof.long("totalMinor")).isEqualTo(lines.sumOf { it.long("amountMinor") }).isEqualTo(-debits)
        assertThat(xof.long("count")).isEqualTo(3)

        val rev = api.get("${base(fx)}/reports/revenue-by-category?from=2026-10-01&to=2026-12-31", fx.owner.accessToken)
        val revLines = series(rev, "XOF").get("categories").items()
        assertThat(revLines.map { (it.get("categoryName")?.asString() ?: "-") to it.long("amountMinor") })
            .containsExactly("Ventes" to 210_000L, "-" to 40_000L)
        assertThat(revLines.first().long("count")).isEqualTo(2)
        assertThat(rev.text("basis")).isEqualTo("IMPORTED_CREDITS")
    }

    @Test
    fun `approved-expense basis counts only approved and paid expenses`() {
        val fx = setup()
        val accountant = api.signUp()
        val manager = api.signUp()
        api.addMember(fx.owner, fx.orgId, accountant, "ACCOUNTANT")
        api.addMember(fx.owner, fx.orgId, manager, "FINANCE_MANAGER")
        val supplies = category(fx, "Fournitures", "EXPENSE")

        fun expense(amount: String, date: String, categoryId: String?, submit: Boolean = true): String {
            val e = api.post("${base(fx)}/expenses", mapOf("description" to "Achat", "amount" to amount, "currency" to "XOF",
                "expenseDate" to date, "categoryId" to categoryId), accountant.accessToken)
            check(e.status == 201) { e.raw }
            if (submit) check(api.post("${base(fx)}/expenses/${e.text("id")}/submit", null, accountant.accessToken).status == 200)
            return e.text("id")
        }
        fun approve(id: String) = check(api.post("${base(fx)}/expenses/$id/approve", null, manager.accessToken).status == 200)

        approve(expense("30000", "2026-11-05", supplies))
        approve(expense("12000", "2026-11-06", null))
        expense("9999", "2026-11-07", supplies) // submitted, not approved
        expense("5000", "2026-11-07", supplies, submit = false) // draft
        val rejected = expense("7000", "2026-11-08", supplies)
        check(api.post("${base(fx)}/expenses/$rejected/reject", mapOf("reason" to "Hors politique d'achat"), manager.accessToken).status == 200)
        approve(expense("8000", "2026-12-01", supplies)) // outside the period

        val r = api.get("${base(fx)}/reports/expenses-by-category?from=2026-11-01&to=2026-11-30&basis=APPROVED_EXPENSES", fx.owner.accessToken)
        assertThat(r.status).isEqualTo(200)
        assertThat(r.text("nature")).isEqualTo("RECORDED_EXPENSES_NOT_AUDITED")
        val xof = series(r, "XOF")
        assertThat(xof.long("totalMinor")).isEqualTo(42_000)
        assertThat(xof.get("categories").items().map { (it.get("categoryName")?.asString() ?: "-") to it.long("amountMinor") })
            .containsExactly("Fournitures" to 30_000L, "-" to 12_000L)

        val withAccount = api.get("${base(fx)}/reports/expenses-by-category?from=2026-11-01&to=2026-11-30&basis=APPROVED_EXPENSES&accountId=${fx.bankAccountId}",
            fx.owner.accessToken)
        assertThat(withAccount.status).isEqualTo(422)
    }

    @Test
    fun `reconciliation report agrees with the registry reconciliation filter`() {
        val fx = setup()
        val run = api.post("${base(fx)}/reconciliation/automatic",
            mapOf("statementAccountId" to fx.bankAccountId, "bookAccountId" to fx.booksAccountId, "from" to "2026-10-01", "to" to "2026-12-31"),
            fx.owner.accessToken)
        assertThat(run.status).isEqualTo(200)

        val r = api.get("${base(fx)}/reports/reconciliation?from=2026-10-01&to=2026-12-31", fx.owner.accessToken)
        assertThat(r.status).isEqualTo(200)
        assertThat(r.text("nature")).isEqualTo("RECONCILIATION_STATE_AT_GENERATION_TIME")
        val accounts = r.json("accounts").items()
        assertThat(accounts).hasSize(2)
        val bank = accounts.single { UUID.fromString(it.get("accountId").asString()) == fx.bankAccountId }

        fun registryCount(accountId: UUID, state: String) =
            api.get("${base(fx)}/transactions?from=2026-10-01&to=2026-12-31&accountId=$accountId&reconciliation=$state", fx.owner.accessToken)
                .json("totalItems").asLong()
        assertThat(bank.long("transactionCount")).isEqualTo(6)
        assertThat(bank.long("reconciledCount")).isEqualTo(registryCount(fx.bankAccountId, "RECONCILED")).isEqualTo(1)
        assertThat(bank.long("unreconciledCount")).isEqualTo(registryCount(fx.bankAccountId, "UNRECONCILED")).isEqualTo(5)
        assertThat(bank.long("reconciledAmountMinor")).isEqualTo(150_000)
        assertThat(bank.long("unreconciledAmountMinor")).isEqualTo(40_000L + 25_000 + 100_000 + 1_500 + 60_000)
        assertThat(bank.get("reconciliationRateBasisPoints").asInt()).isEqualTo(1667)

        // Pending proposals and open exceptions mirror the reconciliation tables.
        val proposedTx = jdbc.sql(
            """SELECT count(DISTINCT t.id) FROM financial_transaction t
               WHERE t.account_id = :a AND EXISTS (SELECT 1 FROM reconciliation_match m WHERE m.status = 'PROPOSED'
               AND (m.statement_transaction_id = t.id OR m.book_transaction_id = t.id))""",
        ).param("a", fx.bankAccountId).query(Long::class.java).single()
        assertThat(bank.long("pendingProposalCount")).isEqualTo(proposedTx).isPositive()
        val openExceptions = jdbc.sql(
            "SELECT count(*) FROM reconciliation_exception x JOIN financial_transaction t ON t.id = x.transaction_id WHERE t.account_id = :a AND x.status = 'OPEN'",
        ).param("a", fx.bankAccountId).query(Long::class.java).single()
        assertThat(bank.get("openExceptions").properties().sumOf { it.value.asLong() }).isEqualTo(openExceptions)

        val totals = r.json("totals").items().single()
        assertThat(totals.long("transactionCount")).isEqualTo(8)
        assertThat(totals.long("reconciledCount")).isEqualTo(2) // one confirmed match = one transaction on each side
    }

    @Test
    fun `periods and filters are validated`() {
        val fx = setup()
        val t = fx.owner.accessToken
        val b = "${base(fx)}/reports"
        assertThat(api.get("$b/cash-flow?to=2026-11-30", t).code).isEqualTo("INVALID_PERIOD")
        assertThat(api.get("$b/cash-flow?from=2026-12-01&to=2026-11-30", t).code).isEqualTo("INVALID_PERIOD")
        assertThat(api.get("$b/cash-flow?from=2025-01-01&to=2026-12-31&granularity=DAY", t).code).isEqualTo("PERIOD_TOO_LARGE")
        assertThat(api.get("$b/cash-flow?from=2025-01-01&to=2026-12-31&granularity=WEEK", t).status).isEqualTo(200)
        assertThat(api.get("$b/reconciliation?from=2020-01-01&to=2026-12-31", t).code).isEqualTo("PERIOD_TOO_LARGE")
        assertThat(api.get("$b/cash-flow?from=2026-11-01&to=2026-11-30&granularity=YEAR", t).code).isEqualTo("MALFORMED_REQUEST")
        assertThat(api.get("$b/cash-flow?from=2026-11-01&to=2026-11-30&currency=XX1", t).code).isEqualTo("INVALID_CURRENCY")
        assertThat(api.get("$b/cash-flow?from=2026-11-01&to=2026-11-30&accountId=${UUID.randomUUID()}", t).status).isEqualTo(404)
        val other = api.orgWithAccounts()
        assertThat(api.get("$b/revenue-by-category?from=2026-11-01&to=2026-11-30&accountId=${other.bankAccountId}", t).status)
            .`as`("another organization's account is not found").isEqualTo(404)
        assertThat(api.get("$b/unknown/export?from=2026-11-01&to=2026-11-30", t).status).isEqualTo(404)
    }

    @Test
    fun `report access follows roles and tenant isolation`() {
        val fx = setup()
        val viewer = api.signUp()
        val operator = api.signUp()
        api.addMember(fx.owner, fx.orgId, viewer, "VIEWER")
        api.addMember(fx.owner, fx.orgId, operator, "OPERATOR")
        val outsider = api.orgWithAccounts().owner
        val path = "${base(fx)}/reports/cash-flow?from=2026-11-01&to=2026-11-30"

        assertThat(api.get(path, viewer.accessToken).status).isEqualTo(200)
        assertThat(api.get(path, operator.accessToken).let { it.status to it.code }).isEqualTo(403 to "FORBIDDEN")
        assertThat(api.get(path, outsider.accessToken).status).isEqualTo(404)
        assertThat(api.get(path, null).status).isEqualTo(401)
        val export = "${base(fx)}/reports/cash-flow/export?from=2026-11-01&to=2026-11-30"
        assertThat(api.get(export, viewer.accessToken).status).`as`("viewers may read but not download").isEqualTo(403)
        assertThat(api.get(export, outsider.accessToken).status).isEqualTo(404)
        assertThat(jdbc.sql("SELECT count(*) FROM audit_event WHERE organization_id = :o AND action = 'report.exported'")
            .param("o", fx.orgId).query(Long::class.java).single()).isZero()
    }

    private fun download(path: String, s: Session) = mvc.perform(
        MockMvcRequestBuilders.get(path).header("Authorization", "Bearer ${s.accessToken}"),
    ).andReturn().response

    @Test
    fun `CSV and XLSX exports are labelled, neutralise formulas and are audited`() {
        val fx = setup()
        val auditor = api.signUp()
        api.addMember(fx.owner, fx.orgId, auditor, "AUDITOR")
        val evil = category(fx, "=HYPERLINK(\"http://x\")", "EXPENSE")
        categorize(fx, txId(fx.bankAccountId, "Loyer novembre"), evil)

        val csv = download("${base(fx)}/reports/expenses-by-category/export?from=2026-11-01&to=2026-11-30&format=CSV", auditor)
        assertThat(csv.status).isEqualTo(200)
        assertThat(csv.contentType).startsWith("text/csv")
        assertThat(csv.getHeader("Content-Disposition")).isEqualTo("attachment; filename=\"expenses-by-category_2026-11-01_2026-11-30.csv\"")
        assertThat(csv.getHeader("X-Report-Nature")).isEqualTo("IMPORTED_FLOWS_NOT_A_VERIFIED_BALANCE")
        assertThat(csv.getHeader("Cache-Control")).isEqualTo("no-store")
        val lines = csv.getContentAsString(Charsets.UTF_8).trim().lines()
        assertThat(lines.first()).isEqualTo("currency,category_id,category,count,amount_minor,amount,share_basis_points")
        val evilLine = lines.single { it.contains("HYPERLINK") }
        assertThat(evilLine).contains("\"'=HYPERLINK(\"\"http://x\"\")\"").endsWith(",1,100000,100000,7905")
        assertThat(lines.drop(1).sumOf { it.split(",")[it.split(",").size - 3].toLong() }).isEqualTo(126_500)

        val xlsx = download("${base(fx)}/reports/cash-flow/export?from=2026-10-01&to=2026-12-31&format=XLSX", auditor)
        assertThat(xlsx.status).isEqualTo(200)
        assertThat(xlsx.contentType).isEqualTo("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
        XSSFWorkbook(ByteArrayInputStream(xlsx.contentAsByteArray)).use { wb ->
            val sheet = wb.getSheet("Report")
            assertThat(sheet.getRow(0).getCell(0).stringCellValue).isEqualTo("currency")
            assertThat(sheet.lastRowNum).isEqualTo(3)
            assertThat(sheet.getRow(2).getCell(6).numericCellValue).isEqualTo(23_500.0)
            val about = wb.getSheet("About")
            val pairs = (0..about.lastRowNum).associate { about.getRow(it).getCell(0).stringCellValue to about.getRow(it).getCell(1).stringCellValue }
            assertThat(pairs["nature"]).isEqualTo("IMPORTED_FLOWS_NOT_A_VERIFIED_BALANCE")
            assertThat(pairs["notice"]).contains("not a verified balance")
        }

        val catXlsx = download("${base(fx)}/reports/expenses-by-category/export?from=2026-11-01&to=2026-11-30&format=XLSX", auditor)
        XSSFWorkbook(ByteArrayInputStream(catXlsx.contentAsByteArray)).use { wb ->
            val cell = (1..wb.getSheet("Report").lastRowNum).map { wb.getSheet("Report").getRow(it).getCell(2) }.single { it.stringCellValue.contains("HYPERLINK") }
            assertThat(cell.cellType).`as`("text is stored as text, never as a formula").isEqualTo(CellType.STRING)
        }

        val events = jdbc.sql("SELECT object_id, metadata->>'format' FROM audit_event WHERE organization_id = :o AND action = 'report.exported' ORDER BY occurred_at")
            .param("o", fx.orgId).query { rs, _ -> rs.getString(1) to rs.getString(2) }.list()
        assertThat(events).containsExactly("expenses-by-category" to "CSV", "cash-flow" to "XLSX", "expenses-by-category" to "XLSX")
    }
}
