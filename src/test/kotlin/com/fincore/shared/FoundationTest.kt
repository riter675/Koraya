package com.fincore.shared

import com.fincore.support.IntegrationTest
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.dao.DataAccessException
import org.junit.jupiter.api.assertThrows
import java.util.UUID

class FoundationTest : IntegrationTest() {
    @Test
    fun `health endpoint reports UP with database`() {
        val r = api.get("/actuator/health")
        assertThat(r.status).isEqualTo(200)
        assertThat(r.text("status")).isEqualTo("UP")
        assertThat(api.get("/actuator/health/readiness").status).isEqualTo(200)
    }

    @Test
    fun `openapi document is served`() {
        val r = api.get("/v3/api-docs")
        assertThat(r.status).isEqualTo(200)
        assertThat(r.json("paths").has("/api/v1/auth/login")).isTrue()
    }

    @Test
    fun `protected endpoints return RFC 9457 problem with 401`() {
        val r = api.get("/api/v1/organizations")
        assertThat(r.status).isEqualTo(401)
        assertThat(r.code).isEqualTo("UNAUTHORIZED")
        assertThat(r.headers["Content-Type"]).contains("application/problem+json")
        assertThat(r.body!!.has("traceId")).isTrue()
    }

    @Test
    fun `garbage bearer token is rejected`() {
        assertThat(api.get("/api/v1/me", "fca_not-a-real-token-at-all").status).isEqualTo(401)
    }

    @Test
    fun `correlation id is echoed when valid and generated otherwise`() {
        val r = api.call("GET", "/actuator/health", headers = mapOf("X-Request-Id" to "abc-12345-req"))
        assertThat(r.headers["X-Request-Id"]).isEqualTo("abc-12345-req")
        val r2 = api.call("GET", "/actuator/health", headers = mapOf("X-Request-Id" to "bad id with spaces and <script>"))
        assertThat(r2.headers["X-Request-Id"]).isNotEqualTo("bad id with spaces and <script>").hasSize(36)
    }

    @Test
    fun `malformed json yields 400 without internals`() {
        val r = api.post("/api/v1/auth/login", "{not json")
        assertThat(r.status).isEqualTo(400)
        assertThat(r.code).isEqualTo("MALFORMED_REQUEST")
        assertThat(r.raw).doesNotContain("Exception").doesNotContain("at com.")
    }

    @Test
    fun `security headers are present`() {
        val r = api.get("/actuator/health")
        assertThat(r.headers["X-Content-Type-Options"]).isEqualTo("nosniff")
        assertThat(r.headers["X-Frame-Options"]).isEqualTo("DENY")
    }

    @Test
    fun `all flyway migrations applied`() {
        val failed = jdbc.sql("SELECT count(*) FROM flyway_schema_history WHERE success = false").query(Long::class.java).single()
        assertThat(failed).isZero()
    }

    @Test
    fun `audit events cannot be updated or deleted`() {
        val id = UUID.randomUUID()
        jdbc.sql("INSERT INTO audit_event (id, action, outcome) VALUES (:id, 'test.event', 'SUCCESS')").param("id", id).update()
        assertThrows<DataAccessException> { jdbc.sql("UPDATE audit_event SET action = 'tampered' WHERE id = :id").param("id", id).update() }
        assertThrows<DataAccessException> { jdbc.sql("DELETE FROM audit_event WHERE id = :id").param("id", id).update() }
        assertThat(jdbc.sql("SELECT action FROM audit_event WHERE id = :id").param("id", id).query(String::class.java).single()).isEqualTo("test.event")
    }
}
