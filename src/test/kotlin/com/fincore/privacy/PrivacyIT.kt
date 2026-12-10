package com.fincore.privacy

import com.fincore.identity.domain.Base32
import com.fincore.identity.domain.Totp
import com.fincore.support.IntegrationTest
import com.fincore.support.Session
import com.fincore.support.importCsv
import com.fincore.support.items
import com.fincore.support.orgWithAccounts
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.time.Instant
import java.util.UUID

class PrivacyIT : IntegrationTest() {
    private val confirm = "FERMER MON COMPTE"

    private fun close(s: Session, password: String = s.password, code: String? = null, confirmation: String = confirm) =
        api.post("/api/v1/me/close", mapOf("password" to password, "code" to code, "confirmation" to confirmation), s.accessToken)

    private fun auditCount(userId: UUID, action: String) =
        jdbc.sql("SELECT count(*) FROM audit_event WHERE actor_user_id = :u AND action = :a").param("u", userId).param("a", action).query(Long::class.java).single()

    /** Organization owned by someone else in which [member] is a co-owner with an API key and a comment. */
    private fun memberWithFootprint(): Triple<com.fincore.support.OrgFixture, Session, String> {
        val fx = api.orgWithAccounts()
        check(api.importCsv(fx, fx.bankAccountId, "Date;Libelle;Montant;Reference\n03/11/2026;Client Kofi;25 000;INV-1").status == 202)
        outbox.drain()
        val member = api.signUp()
        api.addMember(fx.owner, fx.orgId, member, "OWNER")
        val base = "/api/v1/organizations/${fx.orgId}"
        val key = api.post("$base/api-keys", mapOf("name" to "ERP", "scopes" to listOf("TRANSACTION_READ")), member.accessToken)
        check(key.status == 201) { key.raw }
        val txId = api.get("$base/transactions", member.accessToken).json("items.0.id").asString()
        check(api.post("$base/transactions/$txId/comments", mapOf("body" to "Facture rapprochee par Ama"), member.accessToken).status == 201)
        return Triple(fx, member, key.text("secret"))
    }

    @Test
    fun `export returns the person's data without secrets and is audited`() {
        val (fx, member, apiKey) = memberWithFootprint()
        val r = api.get("/api/v1/me/data-export", member.accessToken)
        assertThat(r.status).isEqualTo(200)
        assertThat(r.headers["Content-Disposition"]).contains("personal-data.json")
        assertThat(r.text("profile.email")).isEqualTo(member.email)
        assertThat(r.json("sessions").size()).isGreaterThanOrEqualTo(1)
        assertThat(r.json("sessions.0.ipAddress").isNull).isFalse()
        assertThat(r.json("memberships").items().map { it.get("organizationId").asString() }).contains(fx.orgId.toString())
        assertThat(r.json("apiKeys").items().single().get("name").asString()).isEqualTo("ERP")
        assertThat(r.json("comments").items().single().get("body").asString()).isEqualTo("Facture rapprochee par Ama")
        assertThat(r.json("auditTrail").items().map { it.get("action").asString() }).contains("auth.user.registered", "api_key.created")
        assertThat(r.json("auditTrailTruncated").asBoolean()).isFalse()
        assertThat(r.raw).doesNotContain("password_hash", "passwordHash", "secret_encrypted", "token_hash", apiKey, member.accessToken)
        assertThat(auditCount(member.userId, "user.data_exported")).isEqualTo(1)

        // A machine client cannot pull a person's data.
        assertThat(api.get("/api/v1/me/data-export", apiKey).code).isEqualTo("USER_SESSION_REQUIRED")
    }

    @Test
    fun `the pre-V2 English phrase is still accepted and the comparison stays exact`() {
        val lower = api.signUp()
        assertThat(close(lower, confirmation = "fermer mon compte").code).isEqualTo("CONFIRMATION_REQUIRED")
        val legacy = close(lower, confirmation = "CLOSE MY ACCOUNT")
        assertThat(legacy.status).`as`(legacy.raw).isEqualTo(200)
    }

    @Test
    fun `closure needs the confirmation phrase and the password, and a co-owner may close`() {
        val (fx, member, _) = memberWithFootprint()
        assertThat(close(member, confirmation = "yes").code).isEqualTo("CONFIRMATION_REQUIRED")
        assertThat(close(member, password = "Wrong-Password-123").code).isEqualTo("INVALID_CREDENTIALS")
        assertThat(auditCount(member.userId, "user.account_close_denied")).isEqualTo(1)
        assertThat(api.get("/api/v1/me", member.accessToken).status).isEqualTo(200)

        // The creator may close: the co-owner keeps the organization owned.
        val creator = close(fx.owner)
        assertThat(creator.status).`as`(creator.raw).isEqualTo(200)
        assertThat(jdbc.sql("SELECT count(*) FROM organization_member WHERE organization_id = :o AND role = 'OWNER' AND status = 'ACTIVE'")
            .param("o", fx.orgId).query(Long::class.java).single()).isEqualTo(1)
    }

    @Test
    fun `sole owner must transfer ownership before closing`() {
        val fx = api.orgWithAccounts()
        val r = close(fx.owner)
        assertThat(r.status).isEqualTo(422)
        assertThat(r.code).isEqualTo("LAST_OWNER")
        assertThat(r.raw).contains(fx.orgId.toString())
        assertThat(api.get("/api/v1/me", fx.owner.accessToken).status).isEqualTo(200)
        assertThat(jdbc.sql("SELECT status FROM app_user WHERE id = :u").param("u", fx.owner.userId).query(String::class.java).single()).isEqualTo("ACTIVE")
    }

    @Test
    fun `with two-factor authentication a current code is required`() {
        val s = api.signUp()
        val secret = Base32.decode(api.post("/api/v1/auth/mfa/totp/enroll", null, s.accessToken).text("secret"))
        check(api.post("/api/v1/auth/mfa/totp/activate", mapOf("code" to Totp.code(secret, Totp.step(Instant.now().epochSecond))), s.accessToken).status == 200)
        assertThat(close(s).code).isEqualTo("MFA_CODE_REQUIRED")
        assertThat(close(s, code = "000000").code).isEqualTo("INVALID_MFA_CODE")
        val next = Totp.code(secret, Totp.step(Instant.now().epochSecond) + 1)
        assertThat(close(s, code = next).status).isEqualTo(200)
    }

    @Test
    fun `closing anonymises the person, ends access everywhere and keeps the organization's records`() {
        val (fx, member, apiKey) = memberWithFootprint()
        val oldEmail = member.email
        mail.sent.clear()

        val r = close(member)
        assertThat(r.status).`as`(r.raw).isEqualTo(200)
        assertThat(r.json("membershipsEnded").asInt()).isEqualTo(1)
        assertThat(r.json("apiKeysRevoked").asInt()).isEqualTo(1)

        // No access left: session, API key, password.
        assertThat(api.get("/api/v1/me", member.accessToken).status).isEqualTo(401)
        assertThat(api.get("/api/v1/organizations/${fx.orgId}/transactions", apiKey).status).isEqualTo(401)
        assertThat(api.post("/api/v1/auth/login", mapOf("email" to oldEmail, "password" to member.password)).status).isEqualTo(401)

        // Identity data is gone; the row (referenced by records and audit) stays, anonymised.
        val row = jdbc.sql("SELECT email, first_name, last_name, phone, status, closed_at IS NOT NULL AS closed FROM app_user WHERE id = :u")
            .param("u", member.userId).query { rs, _ -> listOf(rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4), rs.getString(5), rs.getBoolean(6)) }.single()
        assertThat(row).containsExactly("closed+${member.userId}@account.invalid", "Compte", "ferme", null, "CLOSED", true)
        for (t in listOf("user_session", "mfa_totp_factor", "mfa_recovery_code", "one_time_token", "mfa_challenge")) {
            assertThat(jdbc.sql("SELECT count(*) FROM $t WHERE user_id = :u").param("u", member.userId).query(Long::class.java).single()).`as`(t).isZero()
        }
        assertThat(jdbc.sql("SELECT count(*) FROM organization_invitation WHERE email_normalized = :e").param("e", oldEmail.lowercase()).query(Long::class.java).single()).isZero()

        // The organization keeps its records; the other owner sees the departure in the member history.
        assertThat(jdbc.sql("SELECT count(*) FROM transaction_comment WHERE author_id = :u").param("u", member.userId).query(Long::class.java).single()).isEqualTo(1)
        assertThat(jdbc.sql("SELECT status FROM organization_member WHERE user_id = :u").param("u", member.userId).query(String::class.java).single()).isEqualTo("REVOKED")
        assertThat(api.get("/api/v1/organizations/${fx.orgId}/transactions", fx.owner.accessToken).status).isEqualTo(200)

        assertThat(auditCount(member.userId, "user.account_closed")).isEqualTo(1)
        assertThat(jdbc.sql("SELECT count(*) FROM audit_event WHERE action = 'organization.member.left' AND organization_id = :o AND metadata->>'reason' = 'account_closed'")
            .param("o", fx.orgId).query(Long::class.java).single()).isEqualTo(1)
        outbox.drain()
        assertThat(mail.lastTo(oldEmail)?.subject).isEqualTo("KORAYA · Votre compte a été fermé")

        // The address is free again: the person can start over with a brand-new account.
        val again = api.signUp(oldEmail)
        assertThat(again.userId).isNotEqualTo(member.userId)
        assertThat(api.get("/api/v1/organizations/${fx.orgId}/transactions", again.accessToken).status).isEqualTo(404)
    }
}
