package com.fincore.organizations

import com.fincore.identity.domain.Base32
import com.fincore.identity.domain.Totp
import com.fincore.support.IntegrationTest
import com.fincore.support.Session
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.time.Instant

class MfaPolicyIT : IntegrationTest() {

    private fun enableMfa(s: Session) {
        val enroll = api.post("/api/v1/auth/mfa/totp/enroll", null, s.accessToken)
        val secret = Base32.decode(enroll.text("secret"))
        val act = api.post("/api/v1/auth/mfa/totp/activate", mapOf("code" to Totp.code(secret, Totp.step(Instant.now().epochSecond))), s.accessToken)
        assertThat(act.status).isEqualTo(200)
    }

    @Test
    fun `an owner without a second factor cannot require one`() {
        val owner = api.signUp()
        val org = api.createOrg(owner)
        val r = api.put("/api/v1/organizations/$org/security", mapOf("requireMfa" to true), owner.accessToken)
        assertThat(r.status).isEqualTo(409)
        assertThat(r.code).isEqualTo("MFA_REQUIRED_TO_ENFORCE")
        assertThat(api.get("/api/v1/organizations/$org/security", owner.accessToken).json("requireMfa").asBoolean()).isFalse()
    }

    @Test
    fun `once required, members without a second factor are refused until they enable it`() {
        val owner = api.signUp()
        val org = api.createOrg(owner)
        val member = api.signUp()
        api.addMember(owner, org, member, "ACCOUNTANT")
        enableMfa(owner)

        val policy = api.put("/api/v1/organizations/$org/security", mapOf("requireMfa" to true), owner.accessToken)
        assertThat(policy.status).isEqualTo(200)
        assertThat(policy.json("requireMfa").asBoolean()).isTrue()
        assertThat(policy.json("membersWithoutMfa").asLong()).isEqualTo(1)

        // The owner keeps working; the member is told why, and still sees the organization in their list.
        assertThat(api.get("/api/v1/organizations/$org", owner.accessToken).status).isEqualTo(200)
        val refused = api.get("/api/v1/organizations/$org/transactions", member.accessToken)
        assertThat(refused.status).isEqualTo(403)
        assertThat(refused.code).isEqualTo("MFA_REQUIRED_BY_ORGANIZATION")
        val mine = api.get("/api/v1/organizations", member.accessToken)
        assertThat(mine.status).isEqualTo(200)
        assertThat(mine.body!![0]["requireMfa"].asBoolean()).isTrue()

        // Enabling MFA verifies the current session: access comes back without signing in again.
        enableMfa(member)
        assertThat(api.get("/api/v1/organizations/$org/transactions", member.accessToken).status).isEqualTo(200)
        val members = api.get("/api/v1/organizations/$org/members", owner.accessToken)
        assertThat((0 until members.body!!.size()).all { members.body!![it]["mfaEnabled"].asBoolean() }).isTrue()

        assertThat(jdbc.sql("SELECT count(*) FROM audit_event WHERE action = 'organization.security_policy.updated' AND organization_id = :o")
            .param("o", org).query(Long::class.java).single()).isEqualTo(1)
    }

    @Test
    fun `members below administrator cannot change the policy`() {
        val owner = api.signUp()
        val org = api.createOrg(owner)
        val manager = api.signUp()
        api.addMember(owner, org, manager, "FINANCE_MANAGER")
        enableMfa(manager)
        assertThat(api.put("/api/v1/organizations/$org/security", mapOf("requireMfa" to true), manager.accessToken).status).isEqualTo(403)
    }
}
