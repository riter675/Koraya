package com.fincore.helpdesk

import com.fincore.notifications.NotificationProperties
import com.fincore.support.IntegrationTest
import com.fincore.support.orgWithAccounts
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired

/** Help centre: a signed-in person sends a request, gets a reference by email, and support receives it. */
class SupportRequestIT : IntegrationTest() {
    @Autowired lateinit var notifications: NotificationProperties

    private fun request(vararg extra: Pair<String, Any?>) = mapOf(
        "category" to "COMPLAINT", "subject" to "Import refusé", "message" to "Mon relevé CSV est refusé sans explication claire.",
    ) + extra

    @Test
    fun `a request is stored, acknowledged with a reference, forwarded to support, and listed for its author only`() {
        val fx = api.orgWithAccounts()
        val other = api.signUp()

        val r = api.post("/api/v1/me/support-requests", request("organizationId" to fx.orgId, "page" to "/app/${fx.orgId}/imports"), fx.owner.accessToken)
        assertThat(r.status).isEqualTo(201)
        val reference = r.text("reference")
        assertThat(reference).matches("SUP-[2-9A-HJ-NP-Z]{6}")
        assertThat(r.text("status")).isEqualTo("OPEN")

        outbox.drain()
        val ack = mail.lastTo(fx.owner.email)!!
        assertThat(ack.subject).isEqualTo("KORAYA · Demande $reference bien reçue")
        assertThat(ack.body).contains("Réclamation").contains("Import refusé")
        val forward = mail.lastTo(notifications.from)!!
        assertThat(forward.subject).isEqualTo("KORAYA · Réclamation $reference : Import refusé")
        assertThat(forward.body).contains(fx.owner.email).contains("Mon relevé CSV est refusé").contains("/app/${fx.orgId}/imports")

        val mine = api.get("/api/v1/me/support-requests", fx.owner.accessToken)
        assertThat(mine.status).isEqualTo(200)
        assertThat(mine.json("0.reference").asString()).isEqualTo(reference)
        assertThat(api.get("/api/v1/me/support-requests", other.accessToken).body!!.size()).isZero()
        assertThat(adminJdbc.sql("SELECT count(*) FROM audit_event WHERE action = 'support.request.created'").query(Long::class.java).single()).isPositive()
    }

    @Test
    fun `the subject cannot inject mail headers and foreign organizations or odd pages are dropped`() {
        val fx = api.orgWithAccounts()
        val stranger = api.orgWithAccounts()
        val r = api.post("/api/v1/me/support-requests",
            request("subject" to "Bonjour\r\nBcc: victim@example.test", "organizationId" to stranger.orgId, "page" to "https://evil.test/x?y=1"),
            fx.owner.accessToken)
        assertThat(r.status).isEqualTo(201)
        val row = adminJdbc.sql("SELECT subject, context_org_id IS NULL AS no_org, page IS NULL AS no_page FROM support_request WHERE reference = :r")
            .param("r", r.text("reference")).query { rs, _ -> Triple(rs.getString(1), rs.getBoolean(2), rs.getBoolean(3)) }.single()
        assertThat(row.first).isEqualTo("Bonjour Bcc: victim@example.test").doesNotContain("\n").doesNotContain("\r")
        assertThat(row.second).`as`("not a member of that organization").isTrue()
        assertThat(row.third).`as`("only in-app paths are kept").isTrue()
    }

    @Test
    fun `invalid input is refused and a daily cap applies`() {
        val s = api.signUp()
        assertThat(api.post("/api/v1/me/support-requests", request("message" to "court"), s.accessToken).status).isIn(400, 422)
        assertThat(api.post("/api/v1/me/support-requests", request("category" to "SPAM"), s.accessToken).status).isIn(400, 422)
        assertThat(api.post("/api/v1/me/support-requests", request()).status).isEqualTo(401)

        repeat(SupportService.DAILY_LIMIT) {
            assertThat(api.post("/api/v1/me/support-requests", request(), s.accessToken).status).isEqualTo(201)
        }
        assertThat(api.post("/api/v1/me/support-requests", request(), s.accessToken).status).isEqualTo(429)
    }

    @Test
    fun `requests are part of the data export and removed when the account is closed`() {
        val s = api.signUp()
        api.post("/api/v1/me/support-requests", request(), s.accessToken)
        val export = api.get("/api/v1/me/data-export", s.accessToken)
        assertThat(export.json("supportRequests").size()).isEqualTo(1)
        assertThat(export.json("supportRequests.0.message").asString()).contains("Mon relevé CSV")

        val closed = api.post("/api/v1/me/close", mapOf("password" to s.password, "confirmation" to "FERMER MON COMPTE"), s.accessToken)
        assertThat(closed.status).isEqualTo(200)
        assertThat(adminJdbc.sql("SELECT count(*) FROM support_request WHERE user_id = :u").param("u", s.userId).query(Long::class.java).single()).isZero()
    }
}
