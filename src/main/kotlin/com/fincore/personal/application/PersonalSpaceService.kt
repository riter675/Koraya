package com.fincore.personal.application

import com.fincore.shared.events.ProductEvents
import com.fincore.shared.events.ProductEvent
import com.fincore.audit.application.AuditEntry
import com.fincore.audit.application.AuditService
import com.fincore.shared.domain.ConflictException
import com.fincore.shared.domain.CurrencyCodes
import com.fincore.shared.domain.NotFoundException
import com.fincore.shared.domain.ValidationException
import com.fincore.shared.infrastructure.PersonalFeature
import com.fincore.shared.security.CurrentUser
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Instant
import java.util.UUID

/** [created] is true only for the call that created the space; later calls return the same space. */
data class PersonalSpaceView(val id: UUID, val defaultCurrency: String, val createdAt: Instant, val created: Boolean = false)

/**
 * The personal space of the signed-in person (ADR-0024): an organization of kind PERSONAL whose only member is its
 * creator. Its data lives under the usual tenant paths, so the access guard and row-level security isolate it exactly
 * like an organization; the database refuses any other member, invitations, API keys and business features.
 */
@Service
class PersonalSpaceService(private val jdbc: JdbcClient, private val audit: AuditService, private val feature: PersonalFeature, private val product: ProductEvents) {

    /** Idempotent: concurrent first calls create one space (unique index) and all return it. */
    @Transactional
    fun open(defaultCurrency: String?): PersonalSpaceView {
        requireEnabled()
        val user = CurrentUser.get()
        val currency = (defaultCurrency ?: "XOF").uppercase()
        if (!CurrencyCodes.isValid(currency)) throw ValidationException("Invalid currency", code = "INVALID_CURRENCY")
        mine(user.userId)?.let { return it }

        val id = UUID.randomUUID()
        val inserted = jdbc.sql(
            """
            INSERT INTO organization (id, legal_name, country, default_currency, created_by, kind)
            VALUES (:id, 'Espace personnel', 'TG', :cur, :u, 'PERSONAL')
            ON CONFLICT (created_by) WHERE kind = 'PERSONAL' DO NOTHING
            """.trimIndent(),
        ).param("id", id).param("cur", currency).param("u", user.userId).update()
        // Another request created it first: return that one. The database keeps its owner an active member (V20).
        if (inserted == 0) return mine(user.userId) ?: throw ConflictException("The personal space is being created, retry", "PERSONAL_SPACE_UNAVAILABLE")

        jdbc.sql("INSERT INTO organization_member (id, organization_id, user_id, role, status) VALUES (:id, :org, :u, 'OWNER', 'ACTIVE')")
            .param("id", UUID.randomUUID()).param("org", id).param("u", user.userId).update()
        DEFAULT_CATEGORIES.forEach { (name, kind) ->
            jdbc.sql("INSERT INTO transaction_category (id, organization_id, name, kind) VALUES (:id, :org, :n, :k)")
                .param("id", UUID.randomUUID()).param("org", id).param("n", name).param("k", kind).update()
        }
        audit.record(AuditEntry("personal_space.created", actorUserId = user.userId, organizationId = id, objectType = "organization",
            objectId = id.toString(), metadata = mapOf("defaultCurrency" to currency)))
        product.record(ProductEvent.SPACE_CREATED, id, user.userId)
        return mine(user.userId)!!.copy(created = true)
    }

    @Transactional(readOnly = true)
    fun get(): PersonalSpaceView {
        requireEnabled()
        return mine(CurrentUser.get().userId) ?: throw NotFoundException("No personal space yet", "PERSONAL_SPACE_NOT_FOUND")
    }

    /** Off (D3): the feature does not exist, so nothing distinguishes it from an unknown path. */
    private fun requireEnabled() { if (!feature.enabled) throw NotFoundException() }

    private fun mine(userId: UUID): PersonalSpaceView? = jdbc.sql(
        """
        SELECT o.id, o.default_currency, o.created_at FROM organization o
        JOIN organization_member m ON m.organization_id = o.id AND m.user_id = :u AND m.status = 'ACTIVE' AND m.role = 'OWNER'
        WHERE o.kind = 'PERSONAL' AND o.created_by = :u AND o.status = 'ACTIVE'
        """.trimIndent(),
    ).param("u", userId).query { rs, _ ->
        PersonalSpaceView(rs.getObject(1, UUID::class.java), rs.getString(2), rs.getTimestamp(3).toInstant())
    }.optional().orElse(null)

    companion object {
        /** Starting categories for everyday money in West Africa; the owner renames, archives or adds freely. */
        val DEFAULT_CATEGORIES = listOf(
            "Salaire et revenus" to "INCOME", "Autres revenus" to "INCOME",
            "Alimentation" to "EXPENSE", "Transport" to "EXPENSE", "Logement" to "EXPENSE", "Téléphone et internet" to "EXPENSE",
            "Famille et solidarité" to "EXPENSE", "Santé" to "EXPENSE", "Scolarité" to "EXPENSE", "Loisirs" to "EXPENSE",
            "Tontine" to "ANY", "Épargne" to "ANY",
        )
    }
}
