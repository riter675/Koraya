package com.fincore.retention

import com.fincore.support.IntegrationTest
import com.fincore.support.OrgFixture
import com.fincore.support.importCsv
import com.fincore.support.orgWithAccounts
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.transaction.support.TransactionTemplate
import java.time.Instant
import java.time.temporal.ChronoUnit.DAYS
import java.util.UUID

class RetentionIT : IntegrationTest() {
    @Autowired lateinit var retention: RetentionService
    @Autowired lateinit var transactionTemplate: TransactionTemplate

    private val now: Instant = Instant.now()
    private fun ago(days: Long) = java.sql.Timestamp.from(now.minus(days, DAYS))
    private fun ahead(days: Long) = java.sql.Timestamp.from(now.plus(days, DAYS))
    private fun bytes() = UUID.randomUUID().toString().toByteArray()

    private fun exists(table: String, where: String, vararg params: Pair<String, Any?>): Boolean {
        var q = jdbc.sql("SELECT count(*) FROM $table WHERE $where")
        params.forEach { (k, v) -> q = q.param(k, v) }
        return q.query(Long::class.java).single() > 0
    }

    private fun session(userId: UUID, createdDaysAgo: Long, expires: java.sql.Timestamp, revoked: java.sql.Timestamp? = null): UUID {
        val id = UUID.randomUUID()
        jdbc.sql("INSERT INTO user_session (id, user_id, created_at, last_seen_at, expires_at, revoked_at, ip_address) VALUES (:id, :u, :c, :c, :e, :r, '192.0.2.10')")
            .param("id", id).param("u", userId).param("c", ago(createdDaysAgo)).param("e", expires).param("r", revoked).update()
        return id
    }

    private fun token(table: String, sessionId: UUID, expires: java.sql.Timestamp): ByteArray {
        val h = bytes()
        jdbc.sql("INSERT INTO $table (token_hash, session_id, expires_at) VALUES (:h, :s, :e)").param("h", h).param("s", sessionId).param("e", expires).update()
        return h
    }

    @Test
    fun `identity data is deleted after its period and live data is kept`() {
        val user = api.signUp()
        val expiredLongAgo = session(user.userId, 120, ago(100))
        val oldToken = token("access_token", expiredLongAgo, ago(100))
        val revokedLongAgo = session(user.userId, 100, ahead(30), revoked = ago(91))
        val tokenOfRevoked = token("refresh_token", revokedLongAgo, ahead(30)) // still "valid" by date, but its session is gone
        val revokedRecently = session(user.userId, 10, ahead(30), revoked = ago(1))
        val expiredToken = token("access_token", revokedRecently, ago(8))
        val freshToken = token("refresh_token", revokedRecently, ahead(1))

        val oldChallenge = bytes(); val newChallenge = bytes()
        listOf(oldChallenge to ago(8), newChallenge to ago(1)).forEach { (h, e) ->
            jdbc.sql("INSERT INTO mfa_challenge (token_hash, user_id, expires_at) VALUES (:h, :u, :e)").param("h", h).param("u", user.userId).param("e", e).update()
        }
        val oldOtt = bytes(); val newOtt = bytes()
        listOf(oldOtt to ago(8), newOtt to ahead(1)).forEach { (h, e) ->
            jdbc.sql("INSERT INTO one_time_token (token_hash, user_id, purpose, expires_at) VALUES (:h, :u, 'PASSWORD_RESET', :e)")
                .param("h", h).param("u", user.userId).param("e", e).update()
        }
        val idemOld = "ret-${UUID.randomUUID()}"; val idemLive = "ret-${UUID.randomUUID()}"
        listOf(idemOld to ago(1), idemLive to ahead(1)).forEach { (k, e) ->
            jdbc.sql("INSERT INTO idempotency_record (scope, principal_id, idempotency_key, request_fingerprint, status, expires_at) VALUES ('test', :p, :k, :f, 'IN_PROGRESS', :e)")
                .param("p", user.userId).param("k", k).param("f", "0".repeat(64)).param("e", e).update()
        }

        retention.purge(now)

        assertThat(exists("user_session", "id = :id", "id" to expiredLongAgo)).isFalse()
        assertThat(exists("access_token", "token_hash = :h", "h" to oldToken)).isFalse()
        assertThat(exists("user_session", "id = :id", "id" to revokedLongAgo)).isFalse()
        assertThat(exists("refresh_token", "token_hash = :h", "h" to tokenOfRevoked)).isFalse()
        assertThat(exists("user_session", "id = :id", "id" to revokedRecently)).isTrue()
        assertThat(exists("access_token", "token_hash = :h", "h" to expiredToken)).isFalse()
        assertThat(exists("refresh_token", "token_hash = :h", "h" to freshToken)).isTrue()
        assertThat(exists("mfa_challenge", "token_hash = :h", "h" to oldChallenge)).isFalse()
        assertThat(exists("mfa_challenge", "token_hash = :h", "h" to newChallenge)).isTrue()
        assertThat(exists("one_time_token", "token_hash = :h", "h" to oldOtt)).isFalse()
        assertThat(exists("one_time_token", "token_hash = :h", "h" to newOtt)).isTrue()
        assertThat(exists("idempotency_record", "idempotency_key = :k", "k" to idemOld)).isFalse()
        assertThat(exists("idempotency_record", "idempotency_key = :k", "k" to idemLive)).isTrue()

        // The signed-up user's real session still works.
        assertThat(api.get("/api/v1/me", user.accessToken).status).isEqualTo(200)
    }

    @Test
    fun `finished outbox events and webhook deliveries are deleted, pending work never`() {
        fun outbox(status: String, processedDaysAgo: Long?, createdDaysAgo: Long): UUID {
            val id = UUID.randomUUID()
            jdbc.sql(
                """INSERT INTO outbox_event (event_id, event_type, aggregate_type, aggregate_id, payload, status, created_at, processed_at, available_at)
                   VALUES (:id, 'retention.test', 't', 'x', '{}'::jsonb, :s, :c, :p, :avail)""",
            ).param("id", id).param("s", status).param("c", ago(createdDaysAgo)).param("p", processedDaysAgo?.let { ago(it) })
                // PENDING rows are dated in the future so the shared outbox processor never picks them up.
                .param("avail", if (status == "PENDING") ahead(365) else ago(createdDaysAgo)).update()
            return id
        }
        val doneOld = outbox("DONE", 31, 32)
        val doneRecent = outbox("DONE", 1, 1)
        val deadRecentish = outbox("DEAD", 100, 100)
        val deadOld = outbox("DEAD", 181, 181)
        val pendingOld = outbox("PENDING", null, 400)

        val fx = api.orgWithAccounts()
        val endpoint = UUID.randomUUID()
        jdbc.sql(
            """INSERT INTO webhook_endpoint (id, organization_id, url, event_types, secret_encrypted, status, created_by)
               VALUES (:id, :o, 'https://hooks.example.test/in', ARRAY['import.completed'], :s, 'ACTIVE', :u)""",
        ).param("id", endpoint).param("o", fx.orgId).param("s", bytes()).param("u", fx.owner.userId).update()
        fun delivery(status: String, createdDaysAgo: Long): UUID {
            val id = UUID.randomUUID()
            jdbc.sql(
                """INSERT INTO webhook_delivery (id, organization_id, endpoint_id, event_id, event_type, body, status, created_at, delivered_at)
                   VALUES (:id, :o, :e, :ev, 'import.completed', '{}', :s, :c, :d)""",
            ).param("id", id).param("o", fx.orgId).param("e", endpoint).param("ev", UUID.randomUUID()).param("s", status)
                .param("c", ago(createdDaysAgo)).param("d", if (status == "SUCCEEDED") ago(createdDaysAgo) else null).update()
            return id
        }
        val deliveredOld = delivery("SUCCEEDED", 91)
        val deadDeliveryOld = delivery("DEAD", 91)
        val failingOld = delivery("FAILED", 91)
        val deliveredRecent = delivery("SUCCEEDED", 5)

        retention.purge(now)

        fun outboxExists(id: UUID) = exists("outbox_event", "event_id = :id", "id" to id)
        assertThat(outboxExists(doneOld)).isFalse()
        assertThat(outboxExists(doneRecent)).isTrue()
        assertThat(outboxExists(deadRecentish)).isTrue()
        assertThat(outboxExists(deadOld)).isFalse()
        assertThat(outboxExists(pendingOld)).isTrue()
        fun deliveryExists(id: UUID) = exists("webhook_delivery", "id = :id", "id" to id)
        assertThat(deliveryExists(deliveredOld)).isFalse()
        assertThat(deliveryExists(deadDeliveryOld)).isFalse()
        assertThat(deliveryExists(failingOld)).`as`("still being retried").isTrue()
        assertThat(deliveryExists(deliveredRecent)).isTrue()
        jdbc.sql("DELETE FROM outbox_event WHERE event_id = :id").param("id", pendingOld).update()
    }

    private fun importJob(fx: OrgFixture, csv: String): UUID {
        check(api.importCsv(fx, fx.bankAccountId, csv, fileName = "releve-${UUID.randomUUID()}.csv").status == 202)
        outbox.drain()
        return jdbc.sql("SELECT id FROM import_job WHERE organization_id = :o ORDER BY created_at DESC LIMIT 1").param("o", fx.orgId).query(UUID::class.java).single()!!
    }

    @Test
    fun `raw files of imports that booked nothing are deleted, files behind booked transactions are kept`() {
        val fx = api.orgWithAccounts()
        val completed = importJob(fx, "Date;Libelle;Montant;Reference\n03/11/2026;Client Kofi;25 000;INV-1")
        val failed = importJob(fx, "Date;Libelle;Montant;Reference\n04/11/2026;Client Ama;12 000;INV-2")
        val failedRecent = importJob(fx, "Date;Libelle;Montant;Reference\n05/11/2026;Client Esi;9 000;INV-3")
        // Synthetic history: two jobs failed technically (one long ago, one yesterday), one completed long ago.
        fun mark(job: UUID, status: String, daysAgo: Long) = jdbc.sql(
            "UPDATE import_job SET status = :s, created_at = :t, completed_at = :t, failure_reason = CASE WHEN :s = 'FAILED' THEN 'simulated' END WHERE id = :id",
        ).param("s", status).param("t", ago(daysAgo)).param("id", job).update()
        mark(completed, "COMPLETED", 400)
        mark(failed, "FAILED", 91)
        mark(failedRecent, "FAILED", 1)
        jdbc.sql("INSERT INTO import_error (import_job_id, organization_id, row_number, error_code, message, raw_row) VALUES (:j, :o, 2, 'INVALID_AMOUNT', 'x', '{\"Libelle\":\"Client Ama\"}'::jsonb)")
            .param("j", failed).param("o", fx.orgId).update()

        retention.purge(now)

        assertThat(exists("import_file", "import_job_id = :j", "j" to completed)).`as`("accounting evidence kept by default").isTrue()
        assertThat(exists("import_file", "import_job_id = :j", "j" to failed)).isFalse()
        assertThat(exists("import_error", "import_job_id = :j AND raw_row IS NULL", "j" to failed)).`as`("raw row erased, error kept").isTrue()
        assertThat(exists("import_job", "id = :j", "j" to failed)).`as`("the job remains as the record of the attempt").isTrue()
        assertThat(exists("import_file", "import_job_id = :j", "j" to failedRecent)).isTrue()

        val retry = api.post("/api/v1/organizations/${fx.orgId}/imports/$failed/retry", null, fx.owner.accessToken)
        assertThat(retry.status).isEqualTo(409)
        assertThat(retry.code).isEqualTo("IMPORT_FILE_PURGED")
        assertThat(jdbc.sql("SELECT status FROM import_job WHERE id = :j").param("j", failed).query(String::class.java).single()).isEqualTo("FAILED")
        assertThat(api.post("/api/v1/organizations/${fx.orgId}/imports/$failedRecent/retry", null, fx.owner.accessToken).status).isEqualTo(200)
    }

    @Test
    fun `usage events and reminders do not outlive their period`() {
        val fx = api.orgWithAccounts()
        val space = UUID.randomUUID().toString().replace("-", "").repeat(2)
        for (days in listOf(396L, 394L)) jdbc.sql(
            "INSERT INTO product_event (event_id, occurred_at, name, subject_key, space_key, space_kind) VALUES (:i, :a, 'import_finished', :s, :s, 'BUSINESS')",
        ).param("i", UUID.randomUUID()).param("a", ago(days)).param("s", space).update()
        for (days in listOf(181L, 179L)) jdbc.sql(
            """INSERT INTO notification (id, organization_id, user_id, kind, dedup_key, in_app, emailed, created_at)
               VALUES (:i, :o, :u, 'APPROVALS_WAITING', :k, true, false, :a)""",
        ).param("i", UUID.randomUUID()).param("o", fx.orgId).param("u", fx.owner.userId).param("k", "r$days").param("a", ago(days)).update()
        retention.purge(now)
        assertThat(jdbc.sql("SELECT count(*) FROM product_event WHERE space_key = :s").param("s", space).query(Long::class.java).single()).isEqualTo(1)
        assertThat(jdbc.sql("SELECT dedup_key FROM notification WHERE user_id = :u").param("u", fx.owner.userId).query(String::class.java).list()).containsExactly("r179")
        adminJdbc.sql("DELETE FROM product_event WHERE space_key = :s").param("s", space).update()
    }

    @Test
    fun `each run is audited with its counts`() {
        val before = jdbc.sql("SELECT count(*) FROM audit_event WHERE action = 'retention.purge.completed'").query(Long::class.java).single()
        val result = retention.purge(now)
        assertThat(result.keys).contains("user_session", "outbox_event.done", "webhook_delivery", "import_file.unused")
        assertThat(result).doesNotContainKey("import_file.completed")
        val meta = jdbc.sql("SELECT metadata::text FROM audit_event WHERE action = 'retention.purge.completed' ORDER BY occurred_at DESC LIMIT 1")
            .query(String::class.java).single()
        assertThat(jdbc.sql("SELECT count(*) FROM audit_event WHERE action = 'retention.purge.completed'").query(Long::class.java).single()).isEqualTo(before + 1)
        assertThat(meta).contains("\"purged\"", "\"user_session\"")
    }

    // ---------------- audit history ----------------

    private fun oldAuditEvent(yearsAgo: Long): UUID {
        val id = UUID.randomUUID()
        jdbc.sql("INSERT INTO audit_event (id, occurred_at, action, outcome) VALUES (:id, :t, 'retention.test.old', 'SUCCESS')")
            .param("id", id).param("t", ago(yearsAgo * 366)).update()
        return id
    }

    @Test
    fun `audit history is purged only through the guarded function and stays append-only otherwise`() {
        val veryOld = oldAuditEvent(3)
        val recentish = oldAuditEvent(1) // 366 days: older than the floor but newer than the cutoff used below

        // Neither the runtime login nor the tenant role can call it (ADR-0020).
        assertThatThrownBy { jdbc.sql("SELECT audit_purge_before(now() - interval '2 years')").query(Long::class.java).single() }
            .rootCause().hasMessageContaining("permission denied")
        assertThatThrownBy {
            transactionTemplate.executeWithoutResult {
                jdbc.sql("SET LOCAL ROLE fincore_app").update()
                jdbc.sql("SELECT audit_purge_before(now() - interval '2 years')").query(Long::class.java).single()
            }
        }.rootCause().hasMessageContaining("permission denied")

        // The operator (schema owner here) can; a cutoff younger than one year is still refused.
        assertThatThrownBy { adminJdbc.sql("SELECT audit_purge_before(now() - interval '6 months')").query(Long::class.java).single() }
            .rootCause().hasMessageContaining("at least one year")

        val purged = adminJdbc.sql("SELECT audit_purge_before(now() - interval '2 years')").query(Long::class.java).single()
        assertThat(purged).isGreaterThanOrEqualTo(1)
        assertThat(exists("audit_event", "id = :id", "id" to veryOld)).isFalse()
        assertThat(exists("audit_event", "id = :id", "id" to recentish)).isTrue()
        assertThat(exists("audit_event", "action = 'audit.purged' AND metadata->>'purged' = :n", "n" to purged.toString())).isTrue()

        // Two barriers remain: the runtime login has no UPDATE/DELETE right on the audit table, and even the owner
        // hits the append-only trigger, which the purge re-enabled.
        assertThatThrownBy { jdbc.sql("DELETE FROM audit_event WHERE id = :id").param("id", recentish).update() }.rootCause().hasMessageContaining("permission denied")
        assertThatThrownBy { jdbc.sql("UPDATE audit_event SET action = 'x' WHERE id = :id").param("id", recentish).update() }.rootCause().hasMessageContaining("permission denied")
        assertThatThrownBy { adminJdbc.sql("DELETE FROM audit_event WHERE id = :id").param("id", recentish).update() }.rootCause().hasMessageContaining("append-only")
        assertThatThrownBy { adminJdbc.sql("UPDATE audit_event SET action = 'x' WHERE id = :id").param("id", recentish).update() }.rootCause().hasMessageContaining("append-only")
    }
}
