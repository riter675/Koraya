package com.fincore.shared.infrastructure

import org.slf4j.LoggerFactory
import org.springframework.beans.factory.SmartInitializingSingleton
import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Component

@ConfigurationProperties(prefix = "fincore.database")
data class DatabaseProperties(
    /**
     * Refuse to start when the connection pool's login could bypass row-level security or alter the schema
     * (ADR-0020). Turn off only for a throw-away local database that has a single user.
     */
    val requireLeastPrivilege: Boolean = true,
)

/**
 * Startup guard for the least-privilege runtime (ADR-0020). Runs after every singleton, hence after Flyway, and
 * checks the login the pool actually uses: not a superuser, no BYPASSRLS, owner of no table (directly or through a
 * role), and a member of the tenant and system roles. Any of these failing means a misconfigured deployment: the
 * application stops instead of running with RLS silently bypassed.
 */
@Component
class DatabasePrivilegeCheck(private val jdbc: JdbcClient, private val props: DatabaseProperties) : SmartInitializingSingleton {
    private val log = LoggerFactory.getLogger(javaClass)

    data class Posture(
        val user: String, val superuser: Boolean, val bypassRls: Boolean, val ownedTables: Int,
        val tenantRole: Boolean, val systemRole: Boolean,
    ) {
        fun problems(): List<String> = buildList {
            if (superuser) add("is a superuser")
            if (bypassRls) add("has BYPASSRLS")
            if (ownedTables > 0) add("owns $ownedTables table(s) in schema public")
            if (!tenantRole) add("is not a member of fincore_app")
            if (!systemRole) add("is not a member of fincore_system")
        }
    }

    fun posture(): Posture = jdbc.sql(
        """
        SELECT r.rolname, r.rolsuper, r.rolbypassrls,
               (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                 WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND pg_has_role(r.oid, c.relowner, 'USAGE'))::int,
               EXISTS (SELECT 1 FROM pg_roles a WHERE a.rolname = 'fincore_app' AND pg_has_role(r.oid, a.oid, 'MEMBER')),
               EXISTS (SELECT 1 FROM pg_roles s WHERE s.rolname = 'fincore_system' AND pg_has_role(r.oid, s.oid, 'MEMBER'))
        FROM pg_roles r WHERE r.rolname = session_user
        """.trimIndent(),
    ).query { rs, _ -> Posture(rs.getString(1), rs.getBoolean(2), rs.getBoolean(3), rs.getInt(4), rs.getBoolean(5), rs.getBoolean(6)) }.single()

    override fun afterSingletonsInstantiated() {
        val p = posture()
        val problems = p.problems()
        if (problems.isEmpty()) {
            log.info("Database runtime login '{}' is least-privilege (no superuser, no BYPASSRLS, owns no table)", p.user)
            return
        }
        val message = "Database runtime login '${p.user}' ${problems.joinToString(", ")}. Connect the pool with the " +
            "runtime login created by deploy/postgres/bootstrap-roles.sql (ADR-0020)."
        check(!props.requireLeastPrivilege) { message }
        log.warn("{} Continuing because fincore.database.require-least-privilege=false.", message)
    }
}
