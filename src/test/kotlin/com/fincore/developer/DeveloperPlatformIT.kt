package com.fincore.developer

import com.fincore.support.IntegrationTest
import com.fincore.support.OrgFixture
import com.fincore.support.importCsv
import com.fincore.support.items
import com.fincore.support.orgWithAccounts
import com.sun.net.httpserver.HttpServer
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import tools.jackson.databind.JsonNode
import java.net.InetAddress
import java.net.InetSocketAddress
import java.util.HexFormat
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.atomic.AtomicInteger
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

class DeveloperPlatformIT : IntegrationTest() {

    /** Loopback HTTP receiver standing in for a customer's endpoint. */
    private class Receiver : AutoCloseable {
        data class Hit(val headers: Map<String, String>, val body: String)
        val hits = CopyOnWriteArrayList<Hit>()
        val status = AtomicInteger(200)
        private val server = HttpServer.create(InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0).apply {
            createContext("/hook") { ex ->
                val body = ex.requestBody.readAllBytes().toString(Charsets.UTF_8)
                hits += Hit(ex.requestHeaders.entries.associate { it.key.lowercase() to it.value.first() }, body)
                ex.sendResponseHeaders(status.get(), -1)
                ex.close()
            }
            start()
        }
        val url get() = "http://127.0.0.1:${server.address.port}/hook"
        override fun close() = server.stop(0)
    }

    private fun base(fx: OrgFixture) = "/api/v1/organizations/${fx.orgId}"

    private fun createKey(fx: OrgFixture, scopes: List<String>, token: String = fx.owner.accessToken, extra: Map<String, Any> = emptyMap()) =
        api.post("${base(fx)}/api-keys", mapOf("name" to "ERP sync", "scopes" to scopes) + extra, token)

    private fun hmac(secret: String, data: String): String {
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(secret.toByteArray(), "HmacSHA256"))
        return HexFormat.of().formatHex(mac.doFinal(data.toByteArray()))
    }

    /** Verifies a delivery the way a receiver must: HMAC over "<t>.<raw body>", constant-time compare. */
    private fun verified(secret: String, hit: Receiver.Hit): Boolean {
        val parts = hit.headers.getValue("fincore-signature").split(',').associate { it.substringBefore('=') to it.substringAfter('=') }
        val expected = hmac(secret, "${parts.getValue("t")}.${hit.body}")
        return java.security.MessageDigest.isEqual(expected.toByteArray(), parts.getValue("v1").toByteArray()) &&
            kotlin.math.abs(System.currentTimeMillis() / 1000 - parts.getValue("t").toLong()) < 300
    }

    private fun json(raw: String): JsonNode = mapper.readTree(raw)

    private fun makeRetriesDue() = jdbc.sql("UPDATE outbox_event SET available_at = now() WHERE status = 'PENDING'").update()

    // ---------------------------------------------------------------------------------------

    @Test
    fun `API key is shown once, works only in its organization and within its scopes, and revocation is immediate`() {
        val fx = api.orgWithAccounts()
        val created = createKey(fx, listOf("TRANSACTION_READ", "REPORT_READ", "CATEGORY_MANAGE"))
        assertThat(created.status).isEqualTo(201)
        val secret = created.text("secret")
        val keyId = created.text("apiKey.id")
        assertThat(secret).startsWith("fck_").hasSize(47)
        assertThat(created.text("apiKey.prefix")).isEqualTo(secret.take(12))
        assertThat(created.json("apiKey.scopes").items().map { it.asString() }).containsExactly("CATEGORY_MANAGE", "REPORT_READ", "TRANSACTION_READ")
        val listed = api.get("${base(fx)}/api-keys", fx.owner.accessToken)
        assertThat(listed.raw).contains(keyId).doesNotContain(secret)
        assertThat(jdbc.sql("SELECT count(*) FROM api_key WHERE token_prefix = :p AND token_hash IS NOT NULL").param("p", secret.take(12))
            .query(Long::class.java).single()).isEqualTo(1)

        assertThat(api.get("${base(fx)}/transactions", secret).status).isEqualTo(200)
        assertThat(api.get("${base(fx)}/reports/cash-flow?from=2026-11-01&to=2026-11-30", secret).status).isEqualTo(200)
        assertThat(api.get("${base(fx)}/sources", secret).status).`as`("SOURCE_READ not in scopes").isEqualTo(403)
        assertThat(api.get("/api/v1/me", secret).code).isEqualTo("USER_SESSION_REQUIRED")
        assertThat(api.post("/api/v1/organizations", mapOf("legalName" to "Autre SARL", "country" to "TG", "rccm" to "TG-LOM-2026-B-9999"), secret).code).isEqualTo("USER_SESSION_REQUIRED")
        val otherOrg = api.createOrg(fx.owner, "Autre Societe SARL")
        assertThat(api.get("/api/v1/organizations/$otherOrg/transactions", secret).status).`as`("same owner, other organization").isEqualTo(404)
        assertThat(api.get("${base(fx)}/api-keys", secret).status).`as`("keys never manage keys").isEqualTo(403)

        // Writes made with a key are attributed to the owner and name the key in the audit trail.
        val cat = api.post("${base(fx)}/categories", mapOf("name" to "Loyer", "kind" to "EXPENSE"), secret)
        assertThat(cat.status).isEqualTo(201)
        val audit = jdbc.sql("SELECT actor_user_id, metadata->>'viaApiKeyId' FROM audit_event WHERE action = 'category.created' AND object_id = :id")
            .param("id", cat.text("id")).query { rs, _ -> rs.getObject(1, UUID::class.java) to rs.getString(2) }.single()
        assertThat(audit).isEqualTo(fx.owner.userId to keyId)

        assertThat(api.delete("${base(fx)}/api-keys/$keyId", fx.owner.accessToken).text("status")).isEqualTo("REVOKED")
        assertThat(api.get("${base(fx)}/transactions", secret).status).isEqualTo(401)
        assertThat(api.get("${base(fx)}/transactions", "fck_" + "A".repeat(43)).status).isEqualTo(401)
        val actions = jdbc.sql("SELECT action FROM audit_event WHERE object_id = :id ORDER BY occurred_at").param("id", keyId).query(String::class.java).list()
        assertThat(actions).containsExactly("api_key.created", "api_key.revoked")
    }

    @Test
    fun `scopes are validated and a key never outlives its creator's rights`() {
        val fx = api.orgWithAccounts()
        for (bad in listOf("MEMBER_MANAGE", "EXPENSE_APPROVE", "RECONCILIATION_APPROVE", "WEBHOOK_MANAGE", "NOPE")) {
            assertThat(createKey(fx, listOf(bad)).code).`as`(bad).isEqualTo("INVALID_SCOPE")
        }
        assertThat(createKey(fx, listOf("TRANSACTION_READ"), extra = mapOf("expiresInDays" to 400)).status).isEqualTo(422)
        val accountant = api.signUp()
        api.addMember(fx.owner, fx.orgId, accountant, "ACCOUNTANT")
        assertThat(createKey(fx, listOf("TRANSACTION_READ"), token = accountant.accessToken).status).isEqualTo(403)

        val admin = api.signUp()
        api.addMember(fx.owner, fx.orgId, admin, "ADMINISTRATOR")
        val secret = createKey(fx, listOf("TRANSACTION_READ", "CATEGORY_MANAGE"), token = admin.accessToken).text("secret")
        assertThat(api.post("${base(fx)}/categories", mapOf("name" to "A", "kind" to "ANY"), secret).status).isEqualTo(201)

        // Demoting the creator shrinks the key to the intersection of its scopes and the new role.
        assertThat(api.put("${base(fx)}/members/${admin.userId}/role", mapOf("role" to "VIEWER"), fx.owner.accessToken).status).isEqualTo(204)
        assertThat(api.post("${base(fx)}/categories", mapOf("name" to "B", "kind" to "ANY"), secret).status).isEqualTo(403)
        assertThat(api.get("${base(fx)}/transactions", secret).status).isEqualTo(200)
        // Removing the creator disables the key.
        assertThat(api.delete("${base(fx)}/members/${admin.userId}", fx.owner.accessToken).status).isIn(200, 204)
        assertThat(api.get("${base(fx)}/transactions", secret).status).isEqualTo(401)
    }

    @Test
    fun `each key has its own rate limit`() {
        val fx = api.orgWithAccounts()
        val slow = createKey(fx, listOf("TRANSACTION_READ"), extra = mapOf("rateLimitPerMinute" to 3)).text("secret")
        val other = createKey(fx, listOf("TRANSACTION_READ")).text("secret")
        // The limiter counts per fixed one-minute window: start in a fresh window so the 4 calls share it.
        val leftInWindow = 60_000 - System.currentTimeMillis() % 60_000
        if (leftInWindow < 15_000) Thread.sleep(leftInWindow + 100)
        repeat(3) { assertThat(api.get("${base(fx)}/transactions", slow).status).isEqualTo(200) }
        val limited = api.get("${base(fx)}/transactions", slow)
        assertThat(limited.status).isEqualTo(429)
        assertThat(limited.code).isEqualTo("RATE_LIMITED")
        assertThat(limited.headers["Retry-After"]).isNotNull()
        assertThat(api.get("${base(fx)}/transactions", other).status).isEqualTo(200)
    }

    @Test
    fun `subscribed events are delivered signed, once per endpoint, with a delivery log`() {
        Receiver().use { rx ->
            val fx = api.orgWithAccounts()
            val wh = api.post("${base(fx)}/webhooks", mapOf("url" to rx.url, "eventTypes" to listOf("import.completed", "expense.approved")), fx.owner.accessToken)
            assertThat(wh.status).isEqualTo(201)
            val secret = wh.text("secret")
            val whId = wh.text("webhook.id")
            assertThat(secret).startsWith("whsec_")
            assertThat(api.get("${base(fx)}/webhooks/$whId", fx.owner.accessToken).raw).doesNotContain(secret)
            assertThat(jdbc.sql("SELECT position(convert_to(:s, 'UTF8') IN secret_encrypted) FROM webhook_endpoint WHERE id = :id")
                .param("s", secret).param("id", UUID.fromString(whId)).query(Int::class.java).single()).`as`("secret stored encrypted").isZero()

            check(api.importCsv(fx, fx.bankAccountId, "Date;Libelle;Montant;Reference\n02/11/2026;Client Kofi;150 000;INV-1\n").status == 202)
            outbox.drain()
            val hit = rx.hits.single()
            assertThat(verified(secret, hit)).isTrue()
            assertThat(verified("whsec_wrong", hit)).isFalse()
            val body = json(hit.body)
            assertThat(body.get("type").asString()).isEqualTo("import.completed")
            assertThat(hit.headers["fincore-event-type"]).isEqualTo("import.completed")
            assertThat(hit.headers["fincore-event-id"]).isEqualTo(body.get("id").asString())
            assertThat(body.get("organizationId").asString()).isEqualTo(fx.orgId.toString())
            assertThat(body.get("data").get("acceptedRows").asInt()).isEqualTo(1)

            // Not subscribed: nothing sent.
            val manager = api.signUp()
            api.addMember(fx.owner, fx.orgId, manager, "FINANCE_MANAGER")
            val e = api.post("${base(fx)}/expenses", mapOf("description" to "Achat", "amount" to "5000", "currency" to "XOF", "expenseDate" to "2026-11-03"),
                fx.owner.accessToken)
            api.post("${base(fx)}/expenses/${e.text("id")}/submit", null, fx.owner.accessToken)
            outbox.drain()
            assertThat(rx.hits).hasSize(1)
            assertThat(api.post("${base(fx)}/expenses/${e.text("id")}/approve", null, manager.accessToken).status).isEqualTo(200)
            outbox.drain()
            assertThat(rx.hits).hasSize(2)
            val approved = json(rx.hits[1].body)
            assertThat(approved.get("type").asString()).isEqualTo("expense.approved")
            assertThat(approved.get("data").get("amountMinor").asLong()).isEqualTo(5000)
            assertThat(approved.get("data").has("description")).`as`("no free text in payloads").isFalse()

            assertThat(api.post("${base(fx)}/webhooks/$whId/ping", null, fx.owner.accessToken).status).isEqualTo(202)
            outbox.drain()
            assertThat(json(rx.hits[2].body).get("type").asString()).isEqualTo("webhook.ping")

            val log = api.get("${base(fx)}/webhooks/$whId/deliveries", fx.owner.accessToken)
            assertThat(log.json("totalItems").asLong()).isEqualTo(3)
            assertThat(log.json("items").items().map { it.get("status").asString() to it.get("attempts").asInt() }).allMatch { it == ("SUCCEEDED" to 1) }
            assertThat(log.json("items").items().map { it.get("lastStatusCode").asInt() }).containsOnly(200)

            // Delivery is at-least-once: a duplicate outbox event for a delivered webhook sends nothing more.
            val deliveryId = log.json("items").items().first().get("id").asString()
            jdbc.sql("INSERT INTO outbox_event (event_id, event_type, aggregate_type, aggregate_id, organization_id, payload) VALUES (:e, 'webhook.delivery', 'webhook_delivery', :d, :o, CAST(:p AS jsonb))")
                .param("e", UUID.randomUUID()).param("d", deliveryId).param("o", fx.orgId).param("p", """{"deliveryId":"$deliveryId"}""").update()
            outbox.drain()
            assertThat(rx.hits).hasSize(3)
        }
    }

    @Test
    fun `failed deliveries are retried, end DEAD, can be redelivered, and a failing endpoint is disabled`() {
        Receiver().use { rx ->
            val fx = api.orgWithAccounts()
            val wh = api.post("${base(fx)}/webhooks", mapOf("url" to rx.url, "eventTypes" to listOf("import.completed")), fx.owner.accessToken)
            val whId = wh.text("webhook.id")
            rx.status.set(500)
            api.post("${base(fx)}/webhooks/$whId/ping", null, fx.owner.accessToken)
            outbox.drain()
            fun delivery() = api.get("${base(fx)}/webhooks/$whId/deliveries", fx.owner.accessToken).json("items").items().single()
            assertThat(delivery().get("status").asString()).isEqualTo("FAILED")
            assertThat(rx.hits).hasSize(1)
            // Backoff: the retry is scheduled at least half the base delay (500 ms) later, never at once.
            val wait = jdbc.sql(
                "SELECT EXTRACT(EPOCH FROM (available_at - now())) FROM outbox_event WHERE event_type = 'webhook.delivery' AND status = 'PENDING' AND organization_id = :o",
            ).param("o", fx.orgId).query(Double::class.java).single()
            assertThat(wait).`as`("backoff: the retry is not immediate").isGreaterThan(0.25)
            outbox.drain()
            assertThat(rx.hits).hasSize(1)

            repeat(10) { makeRetriesDue(); outbox.drain() }
            val dead = delivery()
            assertThat(dead.get("status").asString()).isEqualTo("DEAD")
            assertThat(dead.get("attempts").asInt()).isEqualTo(8)
            assertThat(dead.get("lastStatusCode").asInt()).isEqualTo(500)
            assertThat(rx.hits).hasSize(8)
            val bodies = rx.hits.map { it.body }.toSet()
            assertThat(bodies).`as`("every retry sends the same bytes").hasSize(1)

            rx.status.set(204)
            val deliveryId = dead.get("id").asString()
            assertThat(api.post("${base(fx)}/webhooks/$whId/deliveries/$deliveryId/redeliver", null, fx.owner.accessToken).status).isEqualTo(202)
            outbox.drain()
            assertThat(delivery().get("status").asString()).isEqualTo("SUCCEEDED")
            assertThat(api.post("${base(fx)}/webhooks/$whId/deliveries/$deliveryId/redeliver", null, fx.owner.accessToken).code).isEqualTo("INVALID_DELIVERY_STATE")

            // Auto-disable after the configured number of consecutive failures (counter preset to save time).
            rx.status.set(503)
            jdbc.sql("UPDATE webhook_endpoint SET consecutive_failures = 49 WHERE id = :id").param("id", UUID.fromString(whId)).update()
            api.post("${base(fx)}/webhooks/$whId/ping", null, fx.owner.accessToken)
            outbox.drain()
            val disabled = api.get("${base(fx)}/webhooks/$whId", fx.owner.accessToken)
            assertThat(disabled.text("status")).isEqualTo("DISABLED")
            assertThat(disabled.text("disabledReason")).contains("50 consecutive")
            assertThat(api.post("${base(fx)}/webhooks/$whId/ping", null, fx.owner.accessToken).code).isEqualTo("WEBHOOK_DISABLED")
            // Remaining retries of the pending delivery are not sent to a disabled endpoint.
            val before = rx.hits.size
            makeRetriesDue(); outbox.drain()
            assertThat(rx.hits).hasSize(before)

            rx.status.set(200)
            val v = disabled.headers["ETag"]!!
            val re = api.patch("${base(fx)}/webhooks/$whId", mapOf("status" to "ACTIVE"), fx.owner.accessToken, mapOf("If-Match" to v))
            assertThat(re.text("status")).isEqualTo("ACTIVE")
            assertThat(re.json("consecutiveFailures").asInt()).isZero()
            assertThat(jdbc.sql("SELECT count(*) FROM audit_event WHERE action = 'webhook.auto_disabled' AND object_id = :id").param("id", whId)
                .query(Long::class.java).single()).isEqualTo(1)
        }
    }

    @Test
    fun `webhook targets are checked against SSRF at registration and before each delivery`() {
        Receiver().use { rx ->
            val fx = api.orgWithAccounts()
            val t = fx.owner.accessToken
            for (url in listOf("https://169.254.169.254/latest/meta-data", "http://10.0.0.1/hook", "https://192.168.1.10/", "ftp://127.0.0.1/",
                    "https://user:pw@127.0.0.1/", "https://[::ffff:10.0.0.1]/", "https://0.0.0.0/", "javascript:alert(1)")) {
                assertThat(api.post("${base(fx)}/webhooks", mapOf("url" to url, "eventTypes" to listOf("import.completed")), t).code).`as`(url)
                    .isEqualTo("INVALID_WEBHOOK_URL")
            }
            assertThat(api.post("${base(fx)}/webhooks", mapOf("url" to rx.url, "eventTypes" to listOf("payment.sent")), t).code).isEqualTo("INVALID_EVENT_TYPE")

            // A target that becomes private after registration (DNS change) is refused at delivery time and not retried.
            val whId = api.post("${base(fx)}/webhooks", mapOf("url" to rx.url, "eventTypes" to listOf("import.completed")), t).text("webhook.id")
            jdbc.sql("UPDATE webhook_endpoint SET url = 'http://10.1.2.3/hook' WHERE id = :id").param("id", UUID.fromString(whId)).update()
            api.post("${base(fx)}/webhooks/$whId/ping", null, t)
            outbox.drain()
            val d = api.get("${base(fx)}/webhooks/$whId/deliveries", t).json("items").items().single()
            assertThat(d.get("status").asString()).isEqualTo("DEAD")
            assertThat(d.get("lastError").asString()).startsWith("Target refused")
            assertThat(rx.hits).isEmpty()
            assertThat(jdbc.sql("SELECT status FROM outbox_event WHERE aggregate_id = :d").param("d", d.get("id").asString()).query(String::class.java).single())
                .isEqualTo("DEAD")
        }
    }

    @Test
    fun `webhook management is reserved to owners and administrators with a session, per tenant, with If-Match and secret rotation`() {
        Receiver().use { rx ->
            val fx = api.orgWithAccounts()
            val accountant = api.signUp()
            api.addMember(fx.owner, fx.orgId, accountant, "ACCOUNTANT")
            val key = createKey(fx, listOf("TRANSACTION_READ")).text("secret")
            val outsider = api.orgWithAccounts().owner
            val body = mapOf("url" to rx.url, "eventTypes" to listOf("import.completed"))
            assertThat(api.post("${base(fx)}/webhooks", body, accountant.accessToken).status).isEqualTo(403)
            assertThat(api.post("${base(fx)}/webhooks", body, key).status).isEqualTo(403)
            assertThat(api.post("${base(fx)}/webhooks", body, outsider.accessToken).status).isEqualTo(404)

            val created = api.post("${base(fx)}/webhooks", body, fx.owner.accessToken)
            val whId = created.text("webhook.id")
            val oldSecret = created.text("secret")
            assertThat(api.get("${base(fx)}/webhooks/$whId", outsider.accessToken).status).isEqualTo(404)
            assertThat(api.patch("${base(fx)}/webhooks/$whId", mapOf("description" to "ERP"), fx.owner.accessToken).code).isEqualTo("MALFORMED_REQUEST")
            assertThat(api.patch("${base(fx)}/webhooks/$whId", mapOf("description" to "ERP"), fx.owner.accessToken, mapOf("If-Match" to "\"0\"")).status).isEqualTo(200)
            assertThat(api.patch("${base(fx)}/webhooks/$whId", mapOf("description" to "ERP 2"), fx.owner.accessToken, mapOf("If-Match" to "\"0\"")).code)
                .isEqualTo("CONCURRENT_MODIFICATION")

            val rotated = api.post("${base(fx)}/webhooks/$whId/rotate-secret", null, fx.owner.accessToken)
            val newSecret = rotated.text("secret")
            assertThat(newSecret).isNotEqualTo(oldSecret)
            api.post("${base(fx)}/webhooks/$whId/ping", null, fx.owner.accessToken)
            outbox.drain()
            assertThat(verified(newSecret, rx.hits.single())).isTrue()
            assertThat(verified(oldSecret, rx.hits.single())).isFalse()

            assertThat(api.delete("${base(fx)}/webhooks/$whId", fx.owner.accessToken).status).isEqualTo(204)
            assertThat(api.get("${base(fx)}/webhooks", fx.owner.accessToken).body!!.size()).isZero()
            val actions = jdbc.sql("SELECT action FROM audit_event WHERE object_id = :id ORDER BY occurred_at").param("id", whId).query(String::class.java).list()
            assertThat(actions).containsExactly("webhook.created", "webhook.updated", "webhook.secret_rotated", "webhook.pinged", "webhook.deleted")
        }
    }
}
