package com.fincore.imports

import com.fincore.support.IntegrationTest
import com.fincore.support.importCsv
import com.fincore.support.items
import com.fincore.support.orgWithAccounts
import org.apache.poi.xssf.usermodel.XSSFWorkbook
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.io.ByteArrayOutputStream
import java.time.LocalDate
import java.util.UUID
import java.util.concurrent.Callable
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors

class ImportIT : IntegrationTest() {

    private val statement = """
        Date;Libelle;Montant;Reference
        02/11/2026;Paiement client Kofi;150 000;INV-001
        03/11/2026;Achat fournitures bureau;-25 000,00;
        03/11/2026;Achat fournitures bureau;-25 000;
    """.trimIndent()

    private fun txCount(accountId: UUID) =
        jdbc.sql("SELECT count(*) FROM financial_transaction WHERE account_id = :a").param("a", accountId).query(Long::class.java).single()

    @Test
    fun `CSV import normalizes French formats into integer minor units`() {
        val fx = api.orgWithAccounts()
        val r = api.importCsv(fx, fx.bankAccountId, statement)
        assertThat(r.status).isEqualTo(202)
        assertThat(r.text("status")).isEqualTo("PENDING")
        assertThat(r.text("scanStatus")).isEqualTo("NOT_CONFIGURED")
        outbox.drain()
        val job = api.get("/api/v1/organizations/${fx.orgId}/imports/${r.text("id")}", fx.owner.accessToken)
        assertThat(job.text("status")).isEqualTo("COMPLETED")
        assertThat(job.json("acceptedRows").asInt()).isEqualTo(3) // two identical lines in one file are both kept
        val amounts = jdbc.sql("SELECT amount_minor FROM financial_transaction WHERE account_id = :a ORDER BY source_row_number")
            .param("a", fx.bankAccountId).query(Long::class.java).list()
        assertThat(amounts).containsExactly(150000L, -25000L, -25000L)
        val original = jdbc.sql("SELECT original_data->>'Montant' FROM financial_transaction WHERE external_ref = 'INV-001' AND account_id = :a")
            .param("a", fx.bankAccountId).query(String::class.java).single()
        assertThat(original).isEqualTo("150 000")
    }

    @Test
    fun `same file cannot be imported twice and overlapping statements create no duplicates`() {
        val fx = api.orgWithAccounts()
        api.importCsv(fx, fx.bankAccountId, statement); outbox.drain()
        val again = api.importCsv(fx, fx.bankAccountId, statement)
        assertThat(again.status).isEqualTo(409)
        assertThat(again.code).isEqualTo("DUPLICATE_FILE")

        val overlapping = statement + "\n05/11/2026;Virement SOTRACO;80 000;\n"
        val r = api.importCsv(fx, fx.bankAccountId, overlapping); outbox.drain()
        val job = api.get("/api/v1/organizations/${fx.orgId}/imports/${r.text("id")}", fx.owner.accessToken)
        assertThat(job.text("status")).isEqualTo("COMPLETED")
        assertThat(job.json("acceptedRows").asInt()).isEqualTo(1)
        assertThat(job.json("duplicateRows").asInt()).isEqualTo(3)
        assertThat(txCount(fx.bankAccountId)).isEqualTo(4)
        val errors = api.get("/api/v1/organizations/${fx.orgId}/imports/${r.text("id")}/errors", fx.owner.accessToken)
        assertThat(errors.json("items").items().map { it.get("code").asString() }).containsOnly("DUPLICATE")
    }

    @Test
    fun `strict mode rejects the whole file and reports each invalid row`() {
        val fx = api.orgWithAccounts()
        val bad = """
            Date;Libelle;Montant;Reference
            02/11/2026;Valide;1 000;
            31/02/2026;Date impossible;1 000;
            04/11/2026;Montant texte;abc;
            05/11/2026;Decimales XOF;10,5;
            06/11/2026;;500;
            07/11/2026;Zero;0;
        """.trimIndent()
        val r = api.importCsv(fx, fx.bankAccountId, bad); outbox.drain()
        val job = api.get("/api/v1/organizations/${fx.orgId}/imports/${r.text("id")}", fx.owner.accessToken)
        assertThat(job.text("status")).isEqualTo("REJECTED")
        assertThat(job.json("rejectedRows").asInt()).isEqualTo(5)
        assertThat(txCount(fx.bankAccountId)).isZero()
        val codes = api.get("/api/v1/organizations/${fx.orgId}/imports/${r.text("id")}/errors", fx.owner.accessToken)
            .json("items").items().associate { it.get("rowNumber").asInt() to it.get("code").asString() }
        assertThat(codes).containsEntry(3, "INVALID_DATE").containsEntry(4, "INVALID_AMOUNT")
            .containsEntry(5, "INVALID_AMOUNT_PRECISION").containsEntry(6, "MISSING_DESCRIPTION").containsEntry(7, "ZERO_AMOUNT")
    }

    @Test
    fun `partial mode keeps valid rows and reports the invalid ones`() {
        val fx = api.orgWithAccounts()
        val mixed = "Date;Libelle;Montant;Devise\n02/11/2026;Ok;1 000;XOF\n03/11/2026;Mauvaise devise;2 000;EUR\n04/11/2026;Devise inconnue;3 000;ZZZ\n"
        val mapping = """{"bookingDate":"Date","amount":"Montant","description":"Libelle","currency":"Devise","dateFormat":"dd/MM/yyyy","decimalSeparator":","}"""
        val r = api.importCsv(fx, fx.bankAccountId, mixed, mapping, allowPartial = true); outbox.drain()
        val job = api.get("/api/v1/organizations/${fx.orgId}/imports/${r.text("id")}", fx.owner.accessToken)
        assertThat(job.text("status")).isEqualTo("COMPLETED_WITH_ERRORS")
        assertThat(job.json("totalRows").asInt()).isEqualTo(3)
        assertThat(job.json("acceptedRows").asInt()).isEqualTo(1)
        assertThat(job.json("rejectedRows").asInt()).isEqualTo(2)
        val codes = api.get("/api/v1/organizations/${fx.orgId}/imports/${r.text("id")}/errors", fx.owner.accessToken)
            .json("items").items().map { it.get("code").asString() }
        assertThat(codes).containsExactly("CURRENCY_MISMATCH", "INVALID_CURRENCY")
    }

    @Test
    fun `missing columns reject the file`() {
        val fx = api.orgWithAccounts()
        val r = api.importCsv(fx, fx.bankAccountId, "Date;Montant\n02/11/2026;100\n"); outbox.drain()
        val job = api.get("/api/v1/organizations/${fx.orgId}/imports/${r.text("id")}", fx.owner.accessToken)
        assertThat(job.text("status")).isEqualTo("REJECTED")
        assertThat(job.text("failureReason")).contains("Libelle")
    }

    @Test
    fun `real file type is checked from content, not from the name`() {
        val fx = api.orgWithAccounts()
        fun up(name: String, bytes: ByteArray) = api.upload("/api/v1/organizations/${fx.orgId}/imports", name, bytes,
            mapOf("accountId" to fx.bankAccountId.toString()), fx.owner.accessToken)
        assertThat(up("releve.csv", "%PDF-1.7 fake".toByteArray()).code).isEqualTo("FILE_TYPE_MISMATCH")
        assertThat(up("releve.csv", byteArrayOf(0x50, 0x4B, 0x03, 0x04, 1, 2)).code).isEqualTo("FILE_TYPE_MISMATCH")
        assertThat(up("releve.xlsx", "Date,amount\n".toByteArray()).code).isEqualTo("FILE_TYPE_MISMATCH")
        assertThat(up("releve.xls", byteArrayOf(0xD0.toByte(), 0xCF.toByte(), 0x11, 0xE0.toByte(), 0)).code).isEqualTo("UNSUPPORTED_FORMAT")
        assertThat(up("releve.exe", "a,b\n".toByteArray()).code).isEqualTo("UNSUPPORTED_FORMAT")
        assertThat(up("releve.csv", ByteArray(0)).code).isEqualTo("EMPTY_FILE")
        val traversal = up("../../etc/passwd.csv", "date,amount,description\n2026-11-02,10,x\n".toByteArray())
        assertThat(traversal.status).isEqualTo(202)
        assertThat(traversal.text("fileName")).isEqualTo("passwd.csv")
    }

    @Test
    fun `invalid mapping is rejected before storing anything`() {
        val fx = api.orgWithAccounts()
        val r = api.importCsv(fx, fx.bankAccountId, statement, """{"bookingDate":"Date","amount":"Montant","debit":"D","description":"Libelle"}""")
        assertThat(r.status).isEqualTo(422)
        assertThat(r.code).isEqualTo("INVALID_MAPPING")
    }

    @Test
    fun `XLSX import reads typed numeric and date cells without floating point drift`() {
        val fx = api.orgWithAccounts("EUR")
        val bytes = ByteArrayOutputStream().use { out ->
            XSSFWorkbook().use { wb ->
                val sheet = wb.createSheet("Releve")
                val dateStyle = wb.createCellStyle().apply { dataFormat = wb.creationHelper.createDataFormat().getFormat("dd/mm/yyyy") }
                sheet.createRow(0).apply { listOf("Date", "Libelle", "Debit", "Credit").forEachIndexed { i, h -> createCell(i).setCellValue(h) } }
                sheet.createRow(1).apply {
                    createCell(0).apply { setCellValue(LocalDate.of(2026, 11, 2)); cellStyle = dateStyle }
                    createCell(1).setCellValue("Vente"); createCell(3).setCellValue(0.1 + 0.2) // 0.30000000000000004 in binary
                }
                sheet.createRow(2).apply {
                    createCell(0).apply { setCellValue(LocalDate.of(2026, 11, 3)); cellStyle = dateStyle }
                    createCell(1).setCellValue("Achat"); createCell(2).setCellValue(1234.56)
                }
                wb.write(out)
            }
            out.toByteArray()
        }
        val r = api.upload("/api/v1/organizations/${fx.orgId}/imports", "releve.xlsx", bytes,
            mapOf("accountId" to fx.bankAccountId.toString(),
                "mapping" to """{"bookingDate":"Date","amount":null,"debit":"Debit","credit":"Credit","description":"Libelle"}"""), fx.owner.accessToken)
        assertThat(r.status).isEqualTo(202)
        assertThat(r.text("format")).isEqualTo("XLSX")
        outbox.drain()
        val amounts = jdbc.sql("SELECT amount_minor FROM financial_transaction WHERE account_id = :a ORDER BY booking_date")
            .param("a", fx.bankAccountId).query(Long::class.java).list()
        assertThat(amounts).containsExactly(30L, -123456L)
    }

    @Test
    fun `idempotency key replays the first response and rejects a different payload`() {
        val fx = api.orgWithAccounts()
        val key = "imp-" + UUID.randomUUID()
        val first = api.importCsv(fx, fx.bankAccountId, statement, idempotencyKey = key)
        val replay = api.importCsv(fx, fx.bankAccountId, statement, idempotencyKey = key)
        assertThat(replay.status).isEqualTo(202)
        assertThat(replay.text("id")).isEqualTo(first.text("id"))
        assertThat(replay.headers["Idempotent-Replayed"]).isEqualTo("true")
        val other = api.importCsv(fx, fx.bankAccountId, statement + "\n09/11/2026;Autre;1;\n", idempotencyKey = key)
        assertThat(other.status).isEqualTo(422)
        assertThat(other.code).isEqualTo("IDEMPOTENCY_KEY_REUSED")
        assertThat(jdbc.sql("SELECT count(*) FROM import_job WHERE account_id = :a").param("a", fx.bankAccountId).query(Long::class.java).single()).isEqualTo(1)
    }

    @Test
    fun `concurrent uploads with the same idempotency key create exactly one import`() {
        val fx = api.orgWithAccounts()
        val key = "imp-" + UUID.randomUUID()
        val pool = Executors.newFixedThreadPool(8)
        val start = CountDownLatch(1)
        val futures = (1..8).map { pool.submit(Callable { start.await(); api.importCsv(fx, fx.bankAccountId, statement, idempotencyKey = key) }) }
        start.countDown()
        val results = futures.map { it.get() }
        pool.shutdown()
        assertThat(results.map { it.status }).allMatch { it == 202 || it == 409 }
        assertThat(results.filter { it.status == 202 }.map { it.text("id") }.toSet()).hasSize(1)
        assertThat(jdbc.sql("SELECT count(*) FROM import_job WHERE account_id = :a").param("a", fx.bankAccountId).query(Long::class.java).single()).isEqualTo(1)
    }

    @Test
    fun `duplicate event delivery and crashed worker are recovered without duplicates`() {
        val fx = api.orgWithAccounts()
        val r = api.importCsv(fx, fx.bankAccountId, statement)
        val jobId = UUID.fromString(r.text("id"))
        // Simulate a worker that claimed the event and crashed: lease expired, status still PROCESSING.
        jdbc.sql("UPDATE outbox_event SET status = 'PROCESSING', attempts = 1, locked_until = now() - interval '1 second' WHERE aggregate_id = :id")
            .param("id", jobId.toString()).update()
        outbox.drain()
        assertThat(api.get("/api/v1/organizations/${fx.orgId}/imports/$jobId", fx.owner.accessToken).text("status")).isEqualTo("COMPLETED")
        // A duplicate delivery of the same event is a no-op.
        jdbc.sql("INSERT INTO outbox_event (event_id, event_type, aggregate_type, aggregate_id, organization_id, payload) VALUES (:e, 'import.requested', 'import_job', :id, :org, CAST(:p AS jsonb))")
            .param("e", UUID.randomUUID()).param("id", jobId.toString()).param("org", fx.orgId).param("p", """{"importJobId":"$jobId"}""").update()
        outbox.drain()
        assertThat(txCount(fx.bankAccountId)).isEqualTo(3)
    }

    @Test
    fun `tenant isolation and RBAC on imports`() {
        val fx = api.orgWithAccounts()
        val other = api.orgWithAccounts()
        // account of org A used under org B's path -> not found
        val cross = api.importCsv(other, fx.bankAccountId, statement, token = other.owner.accessToken)
        assertThat(cross.status).isEqualTo(404)
        val r = api.importCsv(fx, fx.bankAccountId, statement)
        assertThat(api.get("/api/v1/organizations/${other.orgId}/imports/${r.text("id")}", other.owner.accessToken).status).isEqualTo(404)
        assertThat(api.get("/api/v1/organizations/${fx.orgId}/imports/${r.text("id")}", other.owner.accessToken).status).isEqualTo(404)
        val viewer = api.signUp()
        api.addMember(fx.owner, fx.orgId, viewer, "VIEWER")
        assertThat(api.importCsv(fx, fx.bankAccountId, statement + "\n", token = viewer.accessToken).status).isEqualTo(403)
    }
}
