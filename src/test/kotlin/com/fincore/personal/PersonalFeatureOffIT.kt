package com.fincore.personal

import com.fincore.support.IntegrationTest
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.test.context.TestPropertySource
import java.util.UUID

/**
 * Decision D3: with KORAYA Personnel switched off on the server, a personal space does not exist for anyone, its
 * owner included, while data export and account closure still include and erase it. Synthetic data only.
 */
@TestPropertySource(properties = ["fincore.personal.enabled=false"])
class PersonalFeatureOffIT : IntegrationTest() {

    /** A space that exists from a time the feature was on: created directly, as the service cannot while it is off. */
    private fun existingSpace(owner: UUID): UUID {
        val id = UUID.randomUUID()
        adminJdbc.sql("INSERT INTO organization (id, legal_name, country, default_currency, created_by, kind) VALUES (:id, 'Espace personnel', 'TG', 'XOF', :u, 'PERSONAL')")
            .param("id", id).param("u", owner).update()
        adminJdbc.sql("INSERT INTO organization_member (id, organization_id, user_id, role, status) VALUES (:m, :id, :u, 'OWNER', 'ACTIVE')")
            .param("m", UUID.randomUUID()).param("id", id).param("u", owner).update()
        return id
    }

    @Test
    fun `when off, the personal space answers 404 to everyone and the profile says so`() {
        val owner = api.signUp()
        assertThat(api.get("/api/v1/me", owner.accessToken).json("features.personalSpace").asBoolean()).isFalse()
        assertThat(api.post("/api/v1/me/personal-space", null, owner.accessToken).status).isEqualTo(404)
        assertThat(adminJdbc.sql("SELECT count(*) FROM organization WHERE kind = 'PERSONAL' AND created_by = :u").param("u", owner.userId)
            .query(Long::class.java).single()).isEqualTo(0L)

        val space = existingSpace(owner.userId)
        assertThat(api.get("/api/v1/me/personal-space", owner.accessToken).status).isEqualTo(404)
        for (path in listOf("balances", "personal-overview", "transactions", "accounts", "transfers")) {
            val r = api.get("/api/v1/organizations/$space/$path", owner.accessToken)
            assertThat(r.status).`as`(path).isEqualTo(404)
        }
        assertThat(api.post("/api/v1/organizations/$space/sources", mapOf("name" to "Espèces", "type" to "CASH"), owner.accessToken).status).isEqualTo(404)
        // Same answer as for a stranger: nothing tells the feature or the space exists.
        val stranger = api.signUp()
        fun shape(token: String) = api.get("/api/v1/organizations/$space/balances", token).let { listOf(it.status, it.code, it.text("detail")) }
        assertThat(shape(stranger.accessToken)).isEqualTo(shape(owner.accessToken))
    }

    @Test
    fun `when off, the export still includes the space and closing the account still erases it`() {
        val owner = api.signUp()
        val space = existingSpace(owner.userId)
        val export = api.get("/api/v1/me/data-export", owner.accessToken)
        assertThat(export.status).isEqualTo(200)
        assertThat(export.text("personalSpace.id")).isEqualTo(space.toString())

        val closed = api.post("/api/v1/me/close", mapOf("password" to owner.password, "confirmation" to "FERMER MON COMPTE"), owner.accessToken)
        assertThat(closed.status).`as`(closed.raw).isIn(200, 204)
        assertThat(adminJdbc.sql("SELECT count(*) FROM organization WHERE id = :s").param("s", space).query(Long::class.java).single()).isEqualTo(0L)
    }
}
