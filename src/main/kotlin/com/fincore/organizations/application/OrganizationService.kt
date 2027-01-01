package com.fincore.organizations.application

import com.fincore.shared.events.ProductEvents
import com.fincore.shared.events.ProductEvent
import com.fincore.audit.application.AuditEntry
import com.fincore.audit.application.AuditService
import com.fincore.authorization.AccessGuard
import com.fincore.authorization.Permission
import com.fincore.authorization.Role
import com.fincore.authorization.SpaceKind
import com.fincore.shared.domain.CurrencyCodes
import com.fincore.shared.domain.ConflictException
import com.fincore.shared.domain.ForbiddenException
import com.fincore.shared.domain.NotFoundException
import com.fincore.shared.domain.ValidationException
import com.fincore.shared.security.AuthenticatedUser
import com.fincore.shared.security.CurrentPrincipal
import com.fincore.shared.security.CurrentUser
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.sql.ResultSet
import java.time.Instant
import java.time.ZoneId
import java.util.Locale
import java.util.UUID

data class OrganizationData(
    val legalName: String,
    val tradeName: String? = null,
    val rccm: String? = null,
    val taxId: String? = null,
    val country: String,
    val address: String? = null,
    val sector: String? = null,
    val phone: String? = null,
    val email: String? = null,
    val legalRepresentative: String? = null,
    val defaultCurrency: String = "XOF",
    val timezone: String = "Africa/Lome",
    val locale: String = "fr-TG",
)

/** Partial update: null means "unchanged". Blank strings clear optional fields. */
/** [membersWithoutMfa]: active members who have not enabled two-factor authentication on their account. */
data class SecurityPolicyView(val requireMfa: Boolean, val membersWithoutMfa: Long)

data class OrganizationPatch(
    val legalName: String? = null,
    val tradeName: String? = null,
    val rccm: String? = null,
    val taxId: String? = null,
    val country: String? = null,
    val address: String? = null,
    val sector: String? = null,
    val phone: String? = null,
    val email: String? = null,
    val legalRepresentative: String? = null,
    val defaultCurrency: String? = null,
    val timezone: String? = null,
    val locale: String? = null,
)

data class OrganizationView(
    val id: UUID,
    val legalName: String,
    val tradeName: String?,
    val rccm: String?,
    val taxId: String?,
    val country: String,
    val address: String?,
    val sector: String?,
    val phone: String?,
    val email: String?,
    val legalRepresentative: String?,
    /** Legal information is declarative until verified by an authorised back-office process. */
    val verificationStatus: String,
    val defaultCurrency: String,
    val timezone: String,
    val locale: String,
    val createdAt: Instant,
    val updatedAt: Instant,
    val version: Long,
    val myRole: String? = null,
    /** Every member must use two-factor authentication to act in this organization. */
    val requireMfa: Boolean = false,
    /** BUSINESS for an organization, PERSONAL for someone's personal space (ADR-0024). */
    val kind: SpaceKind = SpaceKind.BUSINESS,
) {
    /**
     * Permissions of [myRole], from the authoritative role matrix. Lets clients adapt their interface without
     * duplicating the matrix; the server still checks every request.
     */
    val myPermissions: List<String>?
        get() = myRole?.let { r -> Role.valueOf(r).permissionsIn(kind).map { it.name }.sorted() }
}

@Service
class OrganizationService(private val jdbc: JdbcClient, private val guard: AccessGuard, private val audit: AuditService, private val product: ProductEvents) {

    @Transactional
    fun create(data: OrganizationData): OrganizationView {
        val user = CurrentUser.get()
        validate(data)
        val id = UUID.randomUUID()
        jdbc.sql(
            """
            INSERT INTO organization (id, legal_name, trade_name, rccm, tax_id, country, address, sector, phone, email,
                                      legal_representative, default_currency, timezone, locale, created_by)
            VALUES (:id, :legal, :trade, :rccm, :tax, :country, :address, :sector, :phone, :email, :rep, :cur, :tz, :locale, :by)
            """.trimIndent(),
        ).param("id", id).param("legal", data.legalName.trim()).param("trade", data.tradeName.clean()).param("rccm", data.rccm.clean())
            .param("tax", data.taxId.clean()).param("country", data.country).param("address", data.address.clean())
            .param("sector", data.sector.clean()).param("phone", data.phone.clean()).param("email", data.email.clean())
            .param("rep", data.legalRepresentative.clean()).param("cur", data.defaultCurrency).param("tz", data.timezone)
            .param("locale", data.locale).param("by", user.userId).update()
        jdbc.sql("INSERT INTO organization_member (id, organization_id, user_id, role, status) VALUES (:id, :org, :u, 'OWNER', 'ACTIVE')")
            .param("id", UUID.randomUUID()).param("org", id).param("u", user.userId).update()
        audit.record(AuditEntry("organization.created", actorUserId = user.userId, organizationId = id, objectType = "organization", objectId = id.toString()))
        product.record(ProductEvent.SPACE_CREATED, id, user.userId)
        return load(id)!!.copy(myRole = Role.OWNER.name)
    }

    /** Business organizations only: a personal space is reached through /me/personal-space (ADR-0024). */
    @Transactional(readOnly = true)
    fun listMine(): List<OrganizationView> {
        val user = CurrentUser.get()
        return jdbc.sql(
            """
            SELECT o.*, m.role AS my_role FROM organization o
            JOIN organization_member m ON m.organization_id = o.id AND m.user_id = :u AND m.status = 'ACTIVE'
            WHERE o.status = 'ACTIVE' AND o.kind = 'BUSINESS' ORDER BY o.legal_name LIMIT 500
            """.trimIndent(),
        ).param("u", user.userId).query(::map).list()
    }

    @Transactional(readOnly = true)
    fun get(orgId: UUID): OrganizationView {
        val access = guard.require(orgId, Permission.ORG_READ)
        return load(orgId)!!.copy(myRole = access.role.name)
    }

    /**
     * Optimistic locking: the client sends the version it read; a concurrent update yields 409.
     * The field-level diff is written to the audit trail (organization history).
     */
    @Transactional
    fun update(orgId: UUID, expectedVersion: Long, patch: OrganizationPatch): OrganizationView {
        val access = guard.require(orgId, Permission.ORG_UPDATE)
        val current = load(orgId) ?: throw NotFoundException("Organization not found")
        val next = OrganizationData(
            legalName = patch.legalName ?: current.legalName,
            tradeName = patch.tradeName.orKeep(current.tradeName),
            rccm = patch.rccm.orKeep(current.rccm),
            taxId = patch.taxId.orKeep(current.taxId),
            country = patch.country ?: current.country,
            address = patch.address.orKeep(current.address),
            sector = patch.sector.orKeep(current.sector),
            phone = patch.phone.orKeep(current.phone),
            email = patch.email.orKeep(current.email),
            legalRepresentative = patch.legalRepresentative.orKeep(current.legalRepresentative),
            defaultCurrency = patch.defaultCurrency ?: current.defaultCurrency,
            timezone = patch.timezone ?: current.timezone,
            locale = patch.locale ?: current.locale,
        )
        validate(next)
        val before = current.toData()
        val changes = diff(before, next)
        if (changes.isEmpty()) return current.copy(myRole = access.role.name)
        // Changing legal identifiers invalidates a previous verification.
        val legalChanged = changes.keys.any { it in setOf("legalName", "rccm", "taxId", "country", "legalRepresentative") }
        val updated = jdbc.sql(
            """
            UPDATE organization SET legal_name=:legal, trade_name=:trade, rccm=:rccm, tax_id=:tax, country=:country, address=:address,
                   sector=:sector, phone=:phone, email=:email, legal_representative=:rep, default_currency=:cur, timezone=:tz, locale=:locale,
                   verification_status = CASE WHEN :legalChanged THEN 'UNVERIFIED' ELSE verification_status END,
                   updated_at=now(), version=version+1
            WHERE id=:id AND version=:v
            """.trimIndent(),
        ).param("legal", next.legalName.trim()).param("trade", next.tradeName.clean()).param("rccm", next.rccm.clean())
            .param("tax", next.taxId.clean()).param("country", next.country).param("address", next.address.clean())
            .param("sector", next.sector.clean()).param("phone", next.phone.clean()).param("email", next.email.clean())
            .param("rep", next.legalRepresentative.clean()).param("cur", next.defaultCurrency).param("tz", next.timezone)
            .param("locale", next.locale).param("legalChanged", legalChanged).param("id", orgId).param("v", expectedVersion).update()
        if (updated == 0) throw ConflictException("The organization was modified concurrently. Reload and retry.", "CONCURRENT_MODIFICATION")
        audit.record(AuditEntry("organization.updated", actorUserId = access.userId, organizationId = orgId, objectType = "organization",
            objectId = orgId.toString(), metadata = mapOf("changes" to changes, "fromVersion" to expectedVersion)))
        return load(orgId)!!.copy(myRole = access.role.name)
    }

    /**
     * Turns the two-factor requirement on or off. Turning it on is refused unless the acting session is itself
     * verified with a second factor, so the person changing the policy cannot lock themselves out.
     */
    @Transactional
    fun setSecurityPolicy(orgId: UUID, requireMfa: Boolean): SecurityPolicyView {
        val access = guard.require(orgId, Permission.ORG_UPDATE)
        val session = (CurrentPrincipal.get() as? AuthenticatedUser)?.sessionId ?: throw ForbiddenException()
        if (requireMfa) {
            val verified = jdbc.sql(
                """
                SELECT EXISTS (SELECT 1 FROM user_session s JOIN mfa_totp_factor f ON f.user_id = s.user_id AND f.status = 'ACTIVE'
                               WHERE s.id = :s AND s.mfa_verified)
                """.trimIndent(),
            ).param("s", session).query(Boolean::class.java).single()
            if (!verified) throw ConflictException("Enable two-factor authentication on your own account first", "MFA_REQUIRED_TO_ENFORCE")
        }
        val before = jdbc.sql("SELECT require_mfa FROM organization WHERE id = :id FOR UPDATE").param("id", orgId).query(Boolean::class.java).single()
        if (before != requireMfa) {
            jdbc.sql("UPDATE organization SET require_mfa = :r, updated_at = now(), version = version + 1 WHERE id = :id")
                .param("r", requireMfa).param("id", orgId).update()
            audit.record(AuditEntry("organization.security_policy.updated", actorUserId = access.userId, organizationId = orgId,
                objectType = "organization", objectId = orgId.toString(), metadata = mapOf("changes" to mapOf("requireMfa" to mapOf("from" to before, "to" to requireMfa)))))
        }
        return securityPolicy(orgId)
    }

    @Transactional(readOnly = true)
    fun getSecurityPolicy(orgId: UUID): SecurityPolicyView {
        guard.require(orgId, Permission.MEMBER_READ)
        return securityPolicy(orgId)
    }

    private fun securityPolicy(orgId: UUID): SecurityPolicyView = jdbc.sql(
        """
        SELECT o.require_mfa,
               (SELECT count(*) FROM organization_member m
                WHERE m.organization_id = o.id AND m.status = 'ACTIVE'
                  AND NOT EXISTS (SELECT 1 FROM mfa_totp_factor f WHERE f.user_id = m.user_id AND f.status = 'ACTIVE')) AS without_mfa
        FROM organization o WHERE o.id = :id
        """.trimIndent(),
    ).param("id", orgId).query { rs, _ -> SecurityPolicyView(rs.getBoolean(1), rs.getLong(2)) }.single()

    private fun diff(a: OrganizationData, b: OrganizationData): Map<String, Map<String, Any?>> {
        val out = linkedMapOf<String, Map<String, Any?>>()
        fun cmp(name: String, x: Any?, y: Any?) { if (x != y) out[name] = mapOf("from" to x, "to" to y) }
        cmp("legalName", a.legalName, b.legalName.trim()); cmp("tradeName", a.tradeName, b.tradeName.clean())
        cmp("rccm", a.rccm, b.rccm.clean()); cmp("taxId", a.taxId, b.taxId.clean()); cmp("country", a.country, b.country)
        cmp("address", a.address, b.address.clean()); cmp("sector", a.sector, b.sector.clean()); cmp("phone", a.phone, b.phone.clean())
        cmp("email", a.email, b.email.clean()); cmp("legalRepresentative", a.legalRepresentative, b.legalRepresentative.clean())
        cmp("defaultCurrency", a.defaultCurrency, b.defaultCurrency); cmp("timezone", a.timezone, b.timezone); cmp("locale", a.locale, b.locale)
        return out
    }

    private fun validate(d: OrganizationData) {
        val errors = linkedMapOf<String, String>()
        if (d.legalName.isBlank() || d.legalName.length > 200) errors["legalName"] = "required, max 200 characters"
        if (!Regex("^[A-Z]{2}$").matches(d.country) || d.country !in Locale.getISOCountries()) errors["country"] = "must be an ISO 3166-1 alpha-2 code"
        if (!CurrencyCodes.isValid(d.defaultCurrency)) errors["defaultCurrency"] = "must be an ISO 4217 code"
        if (runCatching { ZoneId.of(d.timezone) }.isFailure) errors["timezone"] = "unknown time zone"
        if (!Regex("^[a-z]{2}(-[A-Z]{2})?$").matches(d.locale)) errors["locale"] = "must look like fr-TG"
        d.email.clean()?.let { if (!Regex("^[^@\\s]{1,64}@[^@\\s]{1,185}\\.[A-Za-z]{2,24}$").matches(it)) errors["email"] = "invalid email" }
        d.phone.clean()?.let { if (!Regex("^\\+?[0-9]{8,15}$").matches(it)) errors["phone"] = "invalid phone number" }
        mapOf("tradeName" to d.tradeName, "legalRepresentative" to d.legalRepresentative).forEach { (k, v) -> if ((v?.length ?: 0) > 200) errors[k] = "max 200 characters" }
        mapOf("rccm" to d.rccm, "taxId" to d.taxId).forEach { (k, v) -> if ((v?.length ?: 0) > 60) errors[k] = "max 60 characters" }
        if ((d.address?.length ?: 0) > 500) errors["address"] = "max 500 characters"
        if ((d.sector?.length ?: 0) > 100) errors["sector"] = "max 100 characters"
        if (errors.isNotEmpty()) throw ValidationException("Invalid organization data", fieldErrors = errors)
    }

    private fun load(id: UUID): OrganizationView? =
        jdbc.sql("SELECT o.*, NULL AS my_role FROM organization o WHERE o.id = :id AND o.status = 'ACTIVE'").param("id", id).query(::map).optional().orElse(null)

    private fun map(rs: ResultSet, @Suppress("UNUSED_PARAMETER") n: Int) = OrganizationView(
        rs.getObject("id", UUID::class.java), rs.getString("legal_name"), rs.getString("trade_name"), rs.getString("rccm"),
        rs.getString("tax_id"), rs.getString("country"), rs.getString("address"), rs.getString("sector"), rs.getString("phone"),
        rs.getString("email"), rs.getString("legal_representative"), rs.getString("verification_status"),
        rs.getString("default_currency"), rs.getString("timezone"), rs.getString("locale"),
        rs.getTimestamp("created_at").toInstant(), rs.getTimestamp("updated_at").toInstant(), rs.getLong("version"), rs.getString("my_role"),
        rs.getBoolean("require_mfa"), SpaceKind.valueOf(rs.getString("kind")),
    )

    private fun OrganizationView.toData() = OrganizationData(legalName, tradeName, rccm, taxId, country, address, sector, phone, email,
        legalRepresentative, defaultCurrency, timezone, locale)
}

private fun String?.clean(): String? = this?.trim()?.takeIf { it.isNotEmpty() }
private fun String?.orKeep(current: String?): String? = if (this == null) current else this.clean()
