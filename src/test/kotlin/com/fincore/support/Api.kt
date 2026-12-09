package com.fincore.support

import com.fincore.shared.outbox.OutboxProcessor
import org.springframework.http.HttpHeaders
import org.springframework.http.MediaType
import org.springframework.mock.web.MockMultipartFile
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.MvcResult
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper
import java.util.UUID
import java.util.concurrent.atomic.AtomicInteger

data class Resp(val status: Int, val body: JsonNode?, val raw: String, val headers: Map<String, String?>) {
    fun json(path: String): JsonNode = path.split('.').fold(body!!) { n, k -> if (k.toIntOrNull() != null) n.get(k.toInt()) else n.get(k) }
    fun text(path: String): String = json(path).asString()
    val code: String? get() = body?.get("code")?.asString()
}

data class Session(val userId: UUID, val email: String, val accessToken: String, val refreshToken: String, val password: String)

class Api(private val mvc: MockMvc, private val mapper: JsonMapper, private val mail: RecordingEmailSender, private val outbox: OutboxProcessor) {
    companion object {
        val seq = AtomicInteger()
        /** Generated per run: a synthetic test password, never a fixed secret-shaped literal in the repository. */
        val PASSWORD: String = "Test-" + java.util.UUID.randomUUID().toString().take(13) + "-Ledger"
    }

    fun uniqueEmail(prefix: String = "user") = "$prefix.${System.nanoTime()}.${seq.incrementAndGet()}@example.test"

    fun call(method: String, path: String, body: Any? = null, token: String? = null, headers: Map<String, String> = emptyMap()): Resp {
        var b: MockHttpServletRequestBuilder = MockMvcRequestBuilders.request(org.springframework.http.HttpMethod.valueOf(method), path)
        if (body != null) b = b.contentType(MediaType.APPLICATION_JSON).content(if (body is String) body else mapper.writeValueAsString(body))
        if (token != null) b = b.header(HttpHeaders.AUTHORIZATION, "Bearer $token")
        headers.forEach { (k, v) -> b = b.header(k, v) }
        return toResp(mvc.perform(b).andReturn())
    }

    fun upload(path: String, fileName: String, content: ByteArray, params: Map<String, String>, token: String, headers: Map<String, String> = emptyMap()): Resp {
        var b = MockMvcRequestBuilders.multipart(path).file(MockMultipartFile("file", fileName, "application/octet-stream", content))
        params.forEach { (k, v) -> b = b.param(k, v) }
        b.header(HttpHeaders.AUTHORIZATION, "Bearer $token")
        headers.forEach { (k, v) -> b.header(k, v) }
        return toResp(mvc.perform(b).andReturn())
    }

    private fun toResp(r: MvcResult): Resp {
        val raw = r.response.getContentAsString(Charsets.UTF_8)
        val node = if (raw.isNotBlank() && (r.response.contentType?.contains("json") == true)) mapper.readTree(raw) else null
        return Resp(r.response.status, node, raw, r.response.headerNames.associateWith { r.response.getHeader(it) })
    }

    fun get(path: String, token: String? = null) = call("GET", path, null, token)
    fun post(path: String, body: Any? = null, token: String? = null, headers: Map<String, String> = emptyMap()) = call("POST", path, body, token, headers)
    fun patch(path: String, body: Any?, token: String?, headers: Map<String, String> = emptyMap()) = call("PATCH", path, body, token, headers)
    fun put(path: String, body: Any?, token: String?) = call("PUT", path, body, token)
    fun delete(path: String, token: String?) = call("DELETE", path, null, token)

    fun register(email: String, password: String = PASSWORD): Resp =
        post("/api/v1/auth/register", mapOf("email" to email, "password" to password, "firstName" to "Ama", "lastName" to "Mensah"))

    /** Registers, delivers the verification email through the outbox, verifies and logs in. */
    fun signUp(email: String = uniqueEmail(), password: String = PASSWORD): Session {
        check(register(email, password).status == 202)
        outbox.drain()
        val token = mail.tokenFrom(email)
        check(post("/api/v1/auth/email/verify", mapOf("token" to token)).status == 200)
        return login(email, password)
    }

    fun login(email: String, password: String = PASSWORD): Session {
        val r = post("/api/v1/auth/login", mapOf("email" to email, "password" to password))
        check(r.status == 200 && r.text("status") == "AUTHENTICATED") { "login failed: ${r.raw}" }
        val me = get("/api/v1/me", r.text("accessToken"))
        return Session(UUID.fromString(me.text("id")), email, r.text("accessToken"), r.text("refreshToken"), password)
    }

    fun createOrg(s: Session, name: String = "Societe Test SARL"): UUID {
        val r = post("/api/v1/organizations", mapOf("legalName" to name, "country" to "TG", "rccm" to "TG-LOM-2026-B-1234"), s.accessToken)
        check(r.status == 201) { r.raw }
        return UUID.fromString(r.text("id"))
    }

    /** Invites [email] with [role] and makes the invited (already signed-up) user accept. */
    fun addMember(owner: Session, orgId: UUID, member: Session, role: String) {
        val r = post("/api/v1/organizations/$orgId/members", mapOf("email" to member.email, "role" to role), owner.accessToken)
        check(r.status == 202) { r.raw }
        outbox.drain()
        val token = mail.tokenFrom(member.email)
        val a = post("/api/v1/invitations/accept", mapOf("token" to token), member.accessToken)
        check(a.status == 200) { a.raw }
    }
}

/** Array elements as a Kotlin list (explicit indexing; avoids ambiguity with JsonNode's own helpers). */
fun JsonNode.items(): List<JsonNode> = (0 until size()).map { get(it) }
