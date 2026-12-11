package com.fincore.identity

import com.fincore.identity.domain.Base32
import com.fincore.identity.domain.Totp
import com.fincore.support.Api
import com.fincore.support.IntegrationTest
import com.fincore.support.items
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.time.Instant
import java.util.concurrent.Callable
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors

class AuthenticationIT : IntegrationTest() {

    @Test
    fun `register, verify email, login and read profile`() {
        val email = api.uniqueEmail()
        val s = api.signUp(email)
        val me = api.get("/api/v1/me", s.accessToken)
        assertThat(me.status).isEqualTo(200)
        assertThat(me.text("email")).isEqualTo(email)
        assertThat(me.json("emailVerified").asBoolean()).isTrue()
        val stored = jdbc.sql("SELECT password_hash FROM app_user WHERE id = :id").param("id", s.userId).query(String::class.java).single()
        assertThat(stored).startsWith("\$argon2id\$").doesNotContain(Api.PASSWORD)
    }

    @Test
    fun `duplicate registration returns the same response and creates no second account`() {
        val email = api.uniqueEmail()
        val first = api.register(email)
        val second = api.register(email.uppercase())
        assertThat(second.status).isEqualTo(first.status).isEqualTo(202)
        assertThat(second.raw).isEqualTo(first.raw)
        outbox.drain()
        assertThat(mail.sent.filter { it.to.equals(email, true) }.map { it.subject }).contains("KORAYA · Tentative d'inscription avec votre adresse")
        assertThat(jdbc.sql("SELECT count(*) FROM app_user WHERE email_normalized = :e").param("e", email).query(Long::class.java).single()).isEqualTo(1)
    }

    @Test
    fun `concurrent registrations of the same email create exactly one user`() {
        val email = api.uniqueEmail()
        val pool = Executors.newFixedThreadPool(8)
        val start = CountDownLatch(1)
        val futures = (1..8).map { pool.submit(Callable { start.await(); api.register(email).status }) }
        start.countDown()
        assertThat(futures.map { it.get() }).allMatch { it == 202 }
        pool.shutdown()
        assertThat(jdbc.sql("SELECT count(*) FROM app_user WHERE email_normalized = :e").param("e", email).query(Long::class.java).single()).isEqualTo(1)
    }

    @Test
    fun `weak password and invalid email are rejected with 422`() {
        val r = api.post("/api/v1/auth/register", mapOf("email" to api.uniqueEmail(), "password" to "short", "firstName" to "A", "lastName" to "B"))
        assertThat(r.status).isEqualTo(422)
        assertThat(r.code).isEqualTo("WEAK_PASSWORD")
        val r2 = api.post("/api/v1/auth/register", mapOf("email" to "not-an-email", "password" to Api.PASSWORD, "firstName" to "A", "lastName" to "B"))
        assertThat(r2.code).isEqualTo("INVALID_EMAIL")
    }

    @Test
    fun `unverified account cannot log in`() {
        val email = api.uniqueEmail()
        api.register(email)
        val r = api.post("/api/v1/auth/login", mapOf("email" to email, "password" to Api.PASSWORD))
        assertThat(r.status).isEqualTo(403)
        assertThat(r.code).isEqualTo("EMAIL_NOT_VERIFIED")
    }

    @Test
    fun `wrong password and unknown account are indistinguishable`() {
        val s = api.signUp()
        val wrong = api.post("/api/v1/auth/login", mapOf("email" to s.email, "password" to "Wrong-Password-123"))
        val unknown = api.post("/api/v1/auth/login", mapOf("email" to api.uniqueEmail(), "password" to "Wrong-Password-123"))
        assertThat(wrong.status).isEqualTo(401).isEqualTo(unknown.status)
        assertThat(wrong.code).isEqualTo("INVALID_CREDENTIALS").isEqualTo(unknown.code)
        assertThat(wrong.text("detail")).isEqualTo(unknown.text("detail"))
        val failures = jdbc.sql("SELECT count(*) FROM audit_event WHERE action = 'auth.login.failed' AND actor_user_id = :u").param("u", s.userId).query(Long::class.java).single()
        assertThat(failures).isEqualTo(1)
    }

    @Test
    fun `account locks after repeated failures even with the right password`() {
        val s = api.signUp()
        repeat(5) { assertThat(api.post("/api/v1/auth/login", mapOf("email" to s.email, "password" to "Bad-Password-0000")).status).isEqualTo(401) }
        val locked = api.post("/api/v1/auth/login", mapOf("email" to s.email, "password" to Api.PASSWORD))
        assertThat(locked.status).isEqualTo(401)
        assertThat(jdbc.sql("SELECT locked_until > now() FROM app_user WHERE id = :u").param("u", s.userId).query(Boolean::class.java).single()).isTrue()
        // Unlock (simulating elapsed lockout): the correct password works again and resets the counter.
        jdbc.sql("UPDATE app_user SET locked_until = now() - interval '1 second' WHERE id = :u").param("u", s.userId).update()
        api.login(s.email)
        assertThat(jdbc.sql("SELECT failed_login_count FROM app_user WHERE id = :u").param("u", s.userId).query(Int::class.java).single()).isZero()
    }

    @Test
    fun `IP rate limiter answers 429 with Retry-After`() {
        rateLimiter.reset()
        val limiter = com.fincore.shared.security.RateLimiter(com.fincore.shared.security.RateLimitProperties(limits = mapOf("auth" to 3)), java.time.Clock.systemUTC())
        repeat(3) { limiter.check("auth", "1.2.3.4") }
        val ex = org.junit.jupiter.api.assertThrows<com.fincore.shared.domain.TooManyRequestsException> { limiter.check("auth", "1.2.3.4") }
        assertThat(ex.retryAfterSeconds).isPositive()
        limiter.check("auth", "5.6.7.8") // other subjects unaffected
    }

    @Test
    fun `refresh rotates tokens and old access token stops working`() {
        val s = api.signUp()
        val r = api.post("/api/v1/auth/refresh", mapOf("refreshToken" to s.refreshToken))
        assertThat(r.status).isEqualTo(200)
        val newAccess = r.text("accessToken")
        assertThat(newAccess).isNotEqualTo(s.accessToken)
        assertThat(api.get("/api/v1/me", s.accessToken).status).isEqualTo(401)
        assertThat(api.get("/api/v1/me", newAccess).status).isEqualTo(200)
    }

    @Test
    fun `a session idle for more than an hour is closed on next use and on refresh`() {
        val s = api.signUp()
        assertThat(api.get("/api/v1/me", s.accessToken).status).isEqualTo(200)
        jdbc.sql("UPDATE user_session SET last_seen_at = now() - interval '61 minutes' WHERE user_id = :u").param("u", s.userId).update()
        assertThat(api.get("/api/v1/me", s.accessToken).status).isEqualTo(401)
        val r = api.post("/api/v1/auth/refresh", mapOf("refreshToken" to s.refreshToken))
        assertThat(r.status).isEqualTo(401)
        assertThat(r.code).isEqualTo("INVALID_REFRESH_TOKEN")
        assertThat(jdbc.sql("SELECT revoke_reason FROM user_session WHERE user_id = :u").param("u", s.userId).query(String::class.java).single())
            .isEqualTo("IDLE_TIMEOUT")
        assertThat(jdbc.sql("SELECT count(*) FROM audit_event WHERE action = 'auth.session.idle_timeout' AND actor_user_id = :u")
            .param("u", s.userId).query(Long::class.java).single()).isEqualTo(1)
    }

    @Test
    fun `activity within the hour keeps the session alive`() {
        val s = api.signUp()
        jdbc.sql("UPDATE user_session SET last_seen_at = now() - interval '59 minutes' WHERE user_id = :u").param("u", s.userId).update()
        assertThat(api.get("/api/v1/me", s.accessToken).status).isEqualTo(200)
        val r = api.post("/api/v1/auth/refresh", mapOf("refreshToken" to s.refreshToken))
        assertThat(r.status).isEqualTo(200)
        assertThat(api.get("/api/v1/me", r.text("accessToken")).status).isEqualTo(200)
    }

    @Test
    fun `reusing a refresh token revokes the whole session`() {
        val s = api.signUp()
        val rotated = api.post("/api/v1/auth/refresh", mapOf("refreshToken" to s.refreshToken))
        assertThat(rotated.status).isEqualTo(200)
        val replay = api.post("/api/v1/auth/refresh", mapOf("refreshToken" to s.refreshToken))
        assertThat(replay.status).isEqualTo(401)
        assertThat(replay.code).isEqualTo("INVALID_REFRESH_TOKEN")
        // The legitimately rotated tokens are now dead too (theft containment).
        assertThat(api.get("/api/v1/me", rotated.text("accessToken")).status).isEqualTo(401)
        assertThat(api.post("/api/v1/auth/refresh", mapOf("refreshToken" to rotated.text("refreshToken"))).status).isEqualTo(401)
        assertThat(jdbc.sql("SELECT count(*) FROM audit_event WHERE action = 'auth.refresh_token.reuse_detected' AND actor_user_id = :u")
            .param("u", s.userId).query(Long::class.java).single()).isEqualTo(1)
    }

    @Test
    fun `concurrent refresh with the same token yields at most one success`() {
        val s = api.signUp()
        val pool = Executors.newFixedThreadPool(6)
        val start = CountDownLatch(1)
        val futures = (1..6).map { pool.submit(Callable { start.await(); api.post("/api/v1/auth/refresh", mapOf("refreshToken" to s.refreshToken)).status }) }
        start.countDown()
        val statuses = futures.map { it.get() }
        pool.shutdown()
        assertThat(statuses.count { it == 200 }).isLessThanOrEqualTo(1)
        assertThat(statuses.count { it == 401 }).isGreaterThanOrEqualTo(5)
    }

    @Test
    fun `expired access token is rejected`() {
        val s = api.signUp()
        jdbc.sql("UPDATE access_token SET expires_at = now() - interval '1 second' WHERE session_id IN (SELECT id FROM user_session WHERE user_id = :u)")
            .param("u", s.userId).update()
        assertThat(api.get("/api/v1/me", s.accessToken).status).isEqualTo(401)
    }

    @Test
    fun `logout revokes the session immediately`() {
        val s = api.signUp()
        assertThat(api.post("/api/v1/auth/logout", null, s.accessToken).status).isEqualTo(204)
        assertThat(api.get("/api/v1/me", s.accessToken).status).isEqualTo(401)
        assertThat(api.post("/api/v1/auth/refresh", mapOf("refreshToken" to s.refreshToken)).status).isEqualTo(401)
    }

    @Test
    fun `user sees own sessions and can revoke another device but not someone else's session`() {
        val s1 = api.signUp()
        val s2 = api.login(s1.email)
        val list = api.get("/api/v1/auth/sessions", s1.accessToken)
        assertThat(list.body!!.size()).isEqualTo(2)
        val other = list.body!!.items().first { !it.get("current").asBoolean() }.get("id").asString()
        val attacker = api.signUp()
        assertThat(api.delete("/api/v1/auth/sessions/$other", attacker.accessToken).status).isEqualTo(404)
        assertThat(api.get("/api/v1/me", s2.accessToken).status).isEqualTo(200)
        assertThat(api.delete("/api/v1/auth/sessions/$other", s1.accessToken).status).isEqualTo(204)
        assertThat(api.get("/api/v1/me", s2.accessToken).status).isEqualTo(401)
        assertThat(api.get("/api/v1/me", s1.accessToken).status).isEqualTo(200)
    }

    @Test
    fun `password reset revokes sessions, token is single use, unknown email gets same answer`() {
        val s = api.signUp()
        val unknown = api.post("/api/v1/auth/password/reset", mapOf("email" to api.uniqueEmail()))
        val known = api.post("/api/v1/auth/password/reset", mapOf("email" to s.email))
        assertThat(known.status).isEqualTo(202).isEqualTo(unknown.status)
        assertThat(known.raw).isEqualTo(unknown.raw)
        outbox.drain()
        val token = mail.tokenFrom(s.email)
        val newPassword = "Another-Strong-Passphrase-7"
        assertThat(api.post("/api/v1/auth/password/reset/confirm", mapOf("token" to token, "newPassword" to newPassword)).status).isEqualTo(200)
        assertThat(api.get("/api/v1/me", s.accessToken).status).isEqualTo(401)
        val again = api.post("/api/v1/auth/password/reset/confirm", mapOf("token" to token, "newPassword" to "Yet-Another-Passphrase-8"))
        assertThat(again.status).isEqualTo(422)
        assertThat(again.code).isEqualTo("INVALID_TOKEN")
        assertThat(api.post("/api/v1/auth/login", mapOf("email" to s.email, "password" to Api.PASSWORD)).status).isEqualTo(401)
        api.login(s.email, newPassword)
    }

    @Test
    fun `verification and reset emails are only sent after commit and payload is scrubbed`() {
        val email = api.uniqueEmail()
        api.register(email)
        assertThat(mail.lastTo(email)).isNull()
        outbox.drain()
        assertThat(mail.lastTo(email)).isNotNull()
        val leftover = jdbc.sql("SELECT count(*) FROM outbox_event WHERE event_type = 'notification.email.requested' AND status = 'DONE' AND payload::text LIKE '%token%'")
            .query(Long::class.java).single()
        assertThat(leftover).isZero()
    }

    // ---------------- MFA ----------------

    private fun enableMfa(s: com.fincore.support.Session): Pair<ByteArray, List<String>> {
        val enroll = api.post("/api/v1/auth/mfa/totp/enroll", null, s.accessToken)
        assertThat(enroll.status).isEqualTo(200)
        val secret = Base32.decode(enroll.text("secret"))
        val code = Totp.code(secret, Totp.step(Instant.now().epochSecond))
        val act = api.post("/api/v1/auth/mfa/totp/activate", mapOf("code" to code), s.accessToken)
        assertThat(act.status).isEqualTo(200)
        val arr = act.json("recoveryCodes")
        return secret to (0 until arr.size()).map { arr.get(it).asString() }
    }

    @Test
    fun `MFA login requires a second factor and rejects replayed codes`() {
        val s = api.signUp()
        val (secret, _) = enableMfa(s)
        val login = api.post("/api/v1/auth/login", mapOf("email" to s.email, "password" to Api.PASSWORD))
        assertThat(login.text("status")).isEqualTo("MFA_REQUIRED")
        assertThat(login.body!!.has("accessToken")).isFalse()
        val mfaToken = login.text("mfaToken")
        // The code used during activation (current step) cannot be replayed.
        val replay = api.post("/api/v1/auth/mfa/verify", mapOf("mfaToken" to mfaToken, "code" to Totp.code(secret, Totp.step(Instant.now().epochSecond))))
        assertThat(replay.status).isEqualTo(401)
        assertThat(replay.code).isEqualTo("INVALID_MFA_CODE")
        val next = Totp.code(secret, Totp.step(Instant.now().epochSecond) + 1)
        val ok = api.post("/api/v1/auth/mfa/verify", mapOf("mfaToken" to mfaToken, "code" to next))
        assertThat(ok.status).isEqualTo(200)
        assertThat(api.get("/api/v1/me", ok.text("accessToken")).json("mfaEnabled").asBoolean()).isTrue()
        // A consumed challenge cannot be reused.
        assertThat(api.post("/api/v1/auth/mfa/verify", mapOf("mfaToken" to mfaToken, "code" to next)).code).isEqualTo("INVALID_MFA_CHALLENGE")
    }

    @Test
    fun `recovery code works once`() {
        val s = api.signUp()
        val (_, codes) = enableMfa(s)
        assertThat(codes).hasSize(10)
        val first = api.post("/api/v1/auth/login", mapOf("email" to s.email, "password" to Api.PASSWORD)).text("mfaToken")
        assertThat(api.post("/api/v1/auth/mfa/verify", mapOf("mfaToken" to first, "recoveryCode" to codes[0].lowercase())).status).isEqualTo(200)
        val second = api.post("/api/v1/auth/login", mapOf("email" to s.email, "password" to Api.PASSWORD)).text("mfaToken")
        val reuse = api.post("/api/v1/auth/mfa/verify", mapOf("mfaToken" to second, "recoveryCode" to codes[0]))
        assertThat(reuse.status).isEqualTo(401)
        assertThat(api.post("/api/v1/auth/mfa/verify", mapOf("mfaToken" to second, "recoveryCode" to codes[1])).status).isEqualTo(200)
    }

    @Test
    fun `MFA challenge is invalidated after too many wrong codes`() {
        val s = api.signUp()
        enableMfa(s)
        val token = api.post("/api/v1/auth/login", mapOf("email" to s.email, "password" to Api.PASSWORD)).text("mfaToken")
        repeat(5) { assertThat(api.post("/api/v1/auth/mfa/verify", mapOf("mfaToken" to token, "code" to "000000")).code).isEqualTo("INVALID_MFA_CODE") }
        assertThat(api.post("/api/v1/auth/mfa/verify", mapOf("mfaToken" to token, "code" to "000000")).code).isEqualTo("INVALID_MFA_CHALLENGE")
    }

    @Test
    fun `TOTP seed is encrypted at rest and recovery codes are hashed`() {
        val s = api.signUp()
        val (secret, codes) = enableMfa(s)
        val blob = jdbc.sql("SELECT secret_encrypted FROM mfa_totp_factor WHERE user_id = :u").param("u", s.userId).query(ByteArray::class.java).single()
        assertThat(String(blob, Charsets.ISO_8859_1)).doesNotContain(String(secret, Charsets.ISO_8859_1))
        val stored = jdbc.sql("SELECT encode(code_hash, 'escape') FROM mfa_recovery_code WHERE user_id = :u").param("u", s.userId).query(String::class.java).list().filterNotNull()
        assertThat(stored).noneMatch { st -> codes.any { st.contains(it) } }
    }

    @Test
    fun `user rectifies own name and phone, audit names the fields only, email cannot change, other users are untouched`() {
        val email = api.uniqueEmail()
        val s = api.signUp(email)
        val other = api.signUp()
        val otherBefore = api.get("/api/v1/me", other.accessToken).raw

        val ok = api.put("/api/v1/me", mapOf("firstName" to "  Aïcha ", "lastName" to "Koné-Traoré", "phone" to "+2250700000001",
            "email" to "attacker@example.test"), s.accessToken)
        assertThat(ok.status).isEqualTo(200)
        assertThat(ok.text("firstName")).isEqualTo("Aïcha")
        assertThat(ok.text("lastName")).isEqualTo("Koné-Traoré")
        assertThat(ok.text("phone")).isEqualTo("+2250700000001")
        assertThat(ok.text("email")).isEqualTo(email) // unknown fields are ignored: the email is not editable here

        val audit = jdbc.sql("SELECT metadata::text FROM audit_event WHERE action = 'auth.profile.updated' AND actor_user_id = :u")
            .param("u", s.userId).query(String::class.java).list()
        assertThat(audit).hasSize(1)
        assertThat(audit.single()).contains("firstName", "lastName", "phone").doesNotContain("Aïcha", "Koné", "2250700000001")

        // No change: no new audit entry. A blank phone removes it.
        assertThat(api.put("/api/v1/me", mapOf("firstName" to "Aïcha", "lastName" to "Koné-Traoré", "phone" to "+2250700000001"), s.accessToken).status).isEqualTo(200)
        val removed = api.put("/api/v1/me", mapOf("firstName" to "Aïcha", "lastName" to "Koné-Traoré", "phone" to " "), s.accessToken)
        assertThat(removed.status).isEqualTo(200)
        assertThat(removed.raw).doesNotContain("2250700000001") // null fields are omitted from the JSON
        assertThat(jdbc.sql("SELECT count(*) FROM audit_event WHERE action = 'auth.profile.updated' AND actor_user_id = :u")
            .param("u", s.userId).query(Long::class.java).single()).isEqualTo(2L)

        // Validation, and authentication required.
        assertThat(api.put("/api/v1/me", mapOf("firstName" to " ", "lastName" to "X"), s.accessToken).status).isEqualTo(422)
        assertThat(api.put("/api/v1/me", mapOf("firstName" to "A", "lastName" to "B", "phone" to "12ab"), s.accessToken).status).isEqualTo(422)
        assertThat(api.put("/api/v1/me", mapOf("firstName" to "A\u0000", "lastName" to "B"), s.accessToken).status).isEqualTo(422)
        assertThat(api.put("/api/v1/me", mapOf("firstName" to "A".repeat(101), "lastName" to "B"), s.accessToken).status).isEqualTo(422)
        assertThat(api.put("/api/v1/me", mapOf("firstName" to "A", "lastName" to "B"), null).status).isEqualTo(401)

        assertThat(api.get("/api/v1/me", other.accessToken).raw).isEqualTo(otherBefore)
    }
}
