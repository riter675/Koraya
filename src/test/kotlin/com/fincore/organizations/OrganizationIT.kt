package com.fincore.organizations

import com.fincore.support.IntegrationTest
import com.fincore.support.items
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.util.concurrent.Callable
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors

class OrganizationIT : IntegrationTest() {

    @Test
    fun `creator becomes owner, organization is listed and readable`() {
        val owner = api.signUp()
        val org = api.createOrg(owner, "Kara Logistique SARL")
        val list = api.get("/api/v1/organizations", owner.accessToken)
        assertThat(list.body!!.items().map { it.get("id").asString() }).contains(org.toString())
        val get = api.get("/api/v1/organizations/$org", owner.accessToken)
        assertThat(get.text("myRole")).isEqualTo("OWNER")
        assertThat(get.text("verificationStatus")).isEqualTo("UNVERIFIED")
        assertThat(get.headers["ETag"]).isEqualTo("\"0\"")
    }

    @Test
    fun `invalid legal data is rejected with field errors`() {
        val owner = api.signUp()
        val r = api.post("/api/v1/organizations", mapOf("legalName" to "X", "country" to "ZZ", "defaultCurrency" to "ABC"), owner.accessToken)
        assertThat(r.status).isEqualTo(422)
        assertThat(r.json("errors").has("country")).isTrue()
        assertThat(r.json("errors").has("defaultCurrency")).isTrue()
    }

    @Test
    fun `outsider cannot see or modify another tenant - existence is not disclosed`() {
        val owner = api.signUp()
        val org = api.createOrg(owner)
        val outsider = api.signUp()
        val endpoints = listOf(
            api.get("/api/v1/organizations/$org", outsider.accessToken),
            api.get("/api/v1/organizations/$org/members", outsider.accessToken),
            api.get("/api/v1/organizations/$org/history", outsider.accessToken),
            api.get("/api/v1/organizations/$org/audit/events", outsider.accessToken),
            api.patch("/api/v1/organizations/$org", mapOf("tradeName" to "pwned"), outsider.accessToken, mapOf("If-Match" to "\"0\"")),
            api.post("/api/v1/organizations/$org/members", mapOf("email" to outsider.email, "role" to "OWNER"), outsider.accessToken),
            api.delete("/api/v1/organizations/$org/members/${owner.userId}", outsider.accessToken),
        )
        assertThat(endpoints.map { it.status }).allMatch { it == 404 }
        val missing = api.get("/api/v1/organizations/${java.util.UUID.randomUUID()}", outsider.accessToken)
        assertThat(missing.raw.replace(Regex("\"(instance|traceId)\":\"[^\"]*\""), ""))
            .isEqualTo(endpoints[0].raw.replace(Regex("\"(instance|traceId)\":\"[^\"]*\""), ""))
        assertThat(api.get("/api/v1/organizations", outsider.accessToken).body!!.size()).isZero()
    }

    @Test
    fun `update uses optimistic locking and records history`() {
        val owner = api.signUp()
        val org = api.createOrg(owner)
        val ok = api.patch("/api/v1/organizations/$org", mapOf("tradeName" to "Kara", "sector" to "Logistique"), owner.accessToken, mapOf("If-Match" to "\"0\""))
        assertThat(ok.status).isEqualTo(200)
        assertThat(ok.headers["ETag"]).isEqualTo("\"1\"")
        val stale = api.patch("/api/v1/organizations/$org", mapOf("tradeName" to "Lost update"), owner.accessToken, mapOf("If-Match" to "\"0\""))
        assertThat(stale.status).isEqualTo(409)
        assertThat(stale.code).isEqualTo("CONCURRENT_MODIFICATION")
        val history = api.get("/api/v1/organizations/$org/history", owner.accessToken)
        val updated = history.json("items").items().first { it.get("action").asString() == "organization.updated" }
        assertThat(updated.get("metadata").get("changes").get("tradeName").get("to").asString()).isEqualTo("Kara")
    }

    @Test
    fun `legal identifier change resets verification status`() {
        val owner = api.signUp()
        val org = api.createOrg(owner)
        jdbc.sql("UPDATE organization SET verification_status = 'VERIFIED' WHERE id = :id").param("id", org).update()
        val r = api.patch("/api/v1/organizations/$org", mapOf("rccm" to "TG-LOM-2026-B-9999"), owner.accessToken, mapOf("If-Match" to "0"))
        assertThat(r.text("verificationStatus")).isEqualTo("UNVERIFIED")
    }

    @Test
    fun `invitation flow - accept requires matching email, token single use`() {
        val owner = api.signUp()
        val org = api.createOrg(owner)
        val accountant = api.signUp()
        val other = api.signUp()
        assertThat(api.post("/api/v1/organizations/$org/members", mapOf("email" to accountant.email, "role" to "ACCOUNTANT"), owner.accessToken).status).isEqualTo(202)
        outbox.drain()
        val token = mail.tokenFrom(accountant.email)
        val wrongUser = api.post("/api/v1/invitations/accept", mapOf("token" to token), other.accessToken)
        assertThat(wrongUser.status).isEqualTo(403)
        assertThat(wrongUser.code).isEqualTo("INVITATION_EMAIL_MISMATCH")
        assertThat(api.post("/api/v1/invitations/accept", mapOf("token" to token), accountant.accessToken).status).isEqualTo(200)
        assertThat(api.post("/api/v1/invitations/accept", mapOf("token" to token), accountant.accessToken).code).isEqualTo("INVALID_TOKEN")
        val asAccountant = api.get("/api/v1/organizations/$org", accountant.accessToken)
        assertThat(asAccountant.text("myRole")).isEqualTo("ACCOUNTANT")
        // Clients adapt their interface from the authoritative matrix: accountants match but never approve.
        val perms = asAccountant.json("myPermissions").items().map { it.asString() }
        assertThat(perms).contains("RECONCILIATION_MATCH", "IMPORT_CREATE").doesNotContain("RECONCILIATION_APPROVE", "MEMBER_MANAGE")
        assertThat(api.get("/api/v1/organizations", accountant.accessToken).body!!.items().single { it.get("id").asString() == org.toString() }
            .get("myPermissions").size()).isEqualTo(perms.size)
    }

    @Test
    fun `RBAC - viewer reads but cannot update, invite or read audit`() {
        val owner = api.signUp()
        val org = api.createOrg(owner)
        val viewer = api.signUp()
        api.addMember(owner, org, viewer, "VIEWER")
        assertThat(api.get("/api/v1/organizations/$org", viewer.accessToken).status).isEqualTo(200)
        assertThat(api.patch("/api/v1/organizations/$org", mapOf("tradeName" to "x"), viewer.accessToken, mapOf("If-Match" to "0")).status).isEqualTo(403)
        assertThat(api.post("/api/v1/organizations/$org/members", mapOf("email" to api.uniqueEmail(), "role" to "VIEWER"), viewer.accessToken).status).isEqualTo(403)
        assertThat(api.get("/api/v1/organizations/$org/audit/events", viewer.accessToken).status).isEqualTo(403)
        assertThat(api.get("/api/v1/organizations/$org/members", viewer.accessToken).status).isEqualTo(403)
    }

    @Test
    fun `auditor reads audit trail filtered by action`() {
        val owner = api.signUp()
        val org = api.createOrg(owner)
        val auditor = api.signUp()
        api.addMember(owner, org, auditor, "AUDITOR")
        val r = api.get("/api/v1/organizations/$org/audit/events?action=organization.created", auditor.accessToken)
        assertThat(r.status).isEqualTo(200)
        assertThat(r.json("totalItems").asLong()).isEqualTo(1)
        assertThat(r.json("items.0.actorUserId").asString()).isEqualTo(owner.userId.toString())
        val id = r.json("items.0.id").asString()
        assertThat(api.get("/api/v1/organizations/$org/audit/events/$id", auditor.accessToken).status).isEqualTo(200)
        val foreignOrg = api.createOrg(api.signUp())
        assertThat(api.get("/api/v1/organizations/$foreignOrg/audit/events/$id", auditor.accessToken).status).isEqualTo(404)
    }

    @Test
    fun `privilege escalation is blocked`() {
        val owner = api.signUp()
        val org = api.createOrg(owner)
        val admin = api.signUp()
        val fm = api.signUp()
        api.addMember(owner, org, admin, "ADMINISTRATOR")
        api.addMember(owner, org, fm, "FINANCE_MANAGER")
        // admin cannot mint an owner, cannot demote the owner, cannot change own role
        assertThat(api.post("/api/v1/organizations/$org/members", mapOf("email" to api.uniqueEmail(), "role" to "OWNER"), admin.accessToken).code).isEqualTo("ROLE_ESCALATION")
        assertThat(api.put("/api/v1/organizations/$org/members/${owner.userId}/role", mapOf("role" to "VIEWER"), admin.accessToken).code).isEqualTo("ROLE_ESCALATION")
        assertThat(api.put("/api/v1/organizations/$org/members/${admin.userId}/role", mapOf("role" to "OWNER"), admin.accessToken).code).isEqualTo("SELF_ROLE_CHANGE")
        assertThat(api.delete("/api/v1/organizations/$org/members/${owner.userId}", admin.accessToken).code).isEqualTo("ROLE_ESCALATION")
        // admin can manage lower roles
        assertThat(api.put("/api/v1/organizations/$org/members/${fm.userId}/role", mapOf("role" to "ACCOUNTANT"), admin.accessToken).status).isEqualTo(204)
    }

    @Test
    fun `last owner cannot leave or be demoted`() {
        val owner = api.signUp()
        val org = api.createOrg(owner)
        val r = api.delete("/api/v1/organizations/$org/members/${owner.userId}", owner.accessToken)
        assertThat(r.status).isEqualTo(422)
        assertThat(r.code).isEqualTo("LAST_OWNER")
    }

    @Test
    fun `concurrent removal of two owners keeps at least one owner`() {
        val a = api.signUp()
        val org = api.createOrg(a)
        val b = api.signUp()
        api.addMember(a, org, b, "OWNER")
        val pool = Executors.newFixedThreadPool(2)
        val start = CountDownLatch(1)
        val f1 = pool.submit(Callable { start.await(); api.delete("/api/v1/organizations/$org/members/${a.userId}", a.accessToken).status })
        val f2 = pool.submit(Callable { start.await(); api.delete("/api/v1/organizations/$org/members/${b.userId}", b.accessToken).status })
        start.countDown()
        val statuses = listOf(f1.get(), f2.get())
        pool.shutdown()
        assertThat(statuses.sorted()).isEqualTo(listOf(204, 422))
        val owners = jdbc.sql("SELECT count(*) FROM organization_member WHERE organization_id = :o AND role = 'OWNER' AND status = 'ACTIVE'")
            .param("o", org).query(Long::class.java).single()
        assertThat(owners).isEqualTo(1)
    }

    @Test
    fun `revoked member loses access immediately and history is kept`() {
        val owner = api.signUp()
        val org = api.createOrg(owner)
        val op = api.signUp()
        api.addMember(owner, org, op, "OPERATOR")
        assertThat(api.get("/api/v1/organizations/$org", op.accessToken).status).isEqualTo(200)
        assertThat(api.delete("/api/v1/organizations/$org/members/${op.userId}", owner.accessToken).status).isEqualTo(204)
        assertThat(api.get("/api/v1/organizations/$org", op.accessToken).status).isEqualTo(404)
        val all = api.get("/api/v1/organizations/$org/members?includeRevoked=true", owner.accessToken)
        assertThat(all.body!!.items().first { it.get("userId").asString() == op.userId.toString() }.get("status").asString()).isEqualTo("REVOKED")
        // re-invitation creates a new active membership
        api.addMember(owner, org, op, "VIEWER")
        assertThat(api.get("/api/v1/organizations/$org", op.accessToken).text("myRole")).isEqualTo("VIEWER")
    }
}
