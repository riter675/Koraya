package com.fincore.shared

import com.fincore.authorization.AccessGuard
import com.fincore.authorization.Permission
import com.fincore.shared.security.AuthenticatedUser
import com.fincore.support.IntegrationTest
import com.fincore.support.OrgFixture
import com.fincore.support.importCsv
import com.fincore.support.orgWithAccounts
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.dao.DataAccessException
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken
import org.springframework.security.core.context.SecurityContextHolder
import org.springframework.transaction.support.TransactionTemplate
import java.util.UUID

/** Row-level security must hold even for queries that "forget" the organization filter (ADR-0014). */
class RowLevelSecurityIT : IntegrationTest() {
    @Autowired lateinit var tx: TransactionTemplate
    @Autowired lateinit var guard: AccessGuard

    @AfterEach
    fun clearContext() = SecurityContextHolder.clearContext()

    private fun orgWithData(): OrgFixture {
        val fx = api.orgWithAccounts()
        check(api.importCsv(fx, fx.bankAccountId, "Date;Libelle;Montant;Reference\n02/11/2026;Client;1 000;R-${UUID.randomUUID()}\n").status == 202)
        outbox.drain()
        return fx
    }

    private fun asTenant(org: UUID) {
        jdbc.sql("SELECT set_config('app.org_id', :o, true)").param("o", org.toString()).query(String::class.java).single()
        jdbc.sql("SET LOCAL ROLE fincore_app").update()
    }

    private fun count(sql: String) = jdbc.sql(sql).query(Long::class.java).single()!!

    @Test
    fun `unfiltered queries only see the current tenant and cross-tenant writes are refused`() {
        val a = orgWithData()
        val b = orgWithData()
        assertThat(count("SELECT count(DISTINCT organization_id) FROM financial_transaction")).`as`("owner role sees all").isGreaterThanOrEqualTo(2)

        tx.executeWithoutResult {
            asTenant(a.orgId)
            assertThat(jdbc.sql("SELECT DISTINCT organization_id FROM financial_transaction").query(UUID::class.java).list()).containsExactly(a.orgId)
            assertThat(jdbc.sql("SELECT id FROM organization").query(UUID::class.java).list()).containsExactly(a.orgId)
            assertThat(count("SELECT count(*) FROM financial_account")).isEqualTo(2)
            assertThat(count("SELECT count(*) FROM import_file")).isEqualTo(1)
            assertThat(count("SELECT count(*) FROM audit_event WHERE organization_id IS DISTINCT FROM '${a.orgId}'")).isZero()
            // Updating another tenant's row silently matches nothing.
            assertThat(jdbc.sql("UPDATE financial_transaction SET internal_reference = 'x' WHERE organization_id = :b").param("b", b.orgId).update()).isZero()
        }
        val refused = assertThrows<DataAccessException> {
            tx.executeWithoutResult {
                asTenant(a.orgId)
                jdbc.sql("INSERT INTO transaction_category (id, organization_id, name, kind) VALUES (:id, :b, 'Intrus', 'ANY')")
                    .param("id", UUID.randomUUID()).param("b", b.orgId).update()
            }
        }
        assertThat(refused.mostSpecificCause.message).contains("row-level security")
    }

    @Test
    fun `the tenant role without a tenant sees nothing (fail closed)`() {
        orgWithData()
        tx.executeWithoutResult {
            jdbc.sql("SET LOCAL ROLE fincore_app").update()
            assertThat(count("SELECT count(*) FROM financial_transaction")).isZero()
            assertThat(count("SELECT count(*) FROM organization_member")).isZero()
        }
    }

    @Test
    fun `the search function is bound to the current tenant and fails closed`() {
        val a = orgWithData()
        val b = orgWithData()
        fun matches() = count("SELECT count(*) FROM transaction_ids_matching('%Client%')")
        tx.executeWithoutResult { jdbc.sql("SET LOCAL ROLE fincore_app").update(); assertThat(matches()).isZero() }
        tx.executeWithoutResult {
            asTenant(a.orgId)
            val ids = jdbc.sql("SELECT * FROM transaction_ids_matching('%Client%')").query(UUID::class.java).list()
            assertThat(ids).hasSize(1)
            assertThat(jdbc.sql("SELECT organization_id FROM financial_transaction WHERE id = :id").param("id", ids.single()).query(UUID::class.java).single())
                .isEqualTo(a.orgId).isNotEqualTo(b.orgId)
        }
    }

    @Test
    fun `AccessGuard enters the tenant context for the transaction only`() {
        val a = orgWithData()
        orgWithData()
        SecurityContextHolder.getContext().authentication =
            UsernamePasswordAuthenticationToken.authenticated(AuthenticatedUser(a.owner.userId, UUID.randomUUID(), a.owner.email), null, emptyList())
        tx.executeWithoutResult {
            guard.require(a.orgId, Permission.TRANSACTION_READ)
            assertThat(jdbc.sql("SELECT current_user").query(String::class.java).single()).isEqualTo("fincore_app")
            assertThat(jdbc.sql("SELECT DISTINCT organization_id FROM financial_transaction").query(UUID::class.java).list()).containsExactly(a.orgId)
        }
        // Next transaction on a pooled connection: back to the owner role, no tenant left behind.
        tx.executeWithoutResult {
            assertThat(jdbc.sql("SELECT current_user").query(String::class.java).single()).isNotEqualTo("fincore_app")
            assertThat(jdbc.sql("SELECT coalesce(current_setting('app.org_id', true), '')").query(String::class.java).single()).isEmpty()
        }
    }
}
