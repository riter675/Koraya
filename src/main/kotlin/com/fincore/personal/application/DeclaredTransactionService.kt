package com.fincore.personal.application

import com.fincore.shared.events.ProductEvents
import com.fincore.shared.events.ProductEvent
import com.fincore.audit.application.AuditEntry
import com.fincore.audit.application.AuditService
import com.fincore.authorization.AccessGuard
import com.fincore.authorization.Permission
import com.fincore.financialdata.application.SourceAccountService
import com.fincore.shared.domain.BusinessRuleException
import com.fincore.shared.domain.ConflictException
import com.fincore.shared.domain.NotFoundException
import com.fincore.shared.domain.ValidationException
import com.fincore.shared.infrastructure.Hashing
import com.fincore.shared.infrastructure.Json
import com.fincore.transactions.application.TransactionOrigin
import com.fincore.transactions.application.TransactionService
import com.fincore.transactions.application.TransactionView
import org.springframework.dao.DuplicateKeyException
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.sql.Date
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID

/** An operation declared by the owner (ADR-0025). [reference] is the owner's own label, kept as the internal reference. */
data class DeclaredOperation(
    val accountId: UUID,
    val bookingDate: LocalDate,
    val amountMinor: Long,
    val description: String,
    val valueDate: LocalDate? = null,
    val transactionType: String? = null,
    val categoryId: UUID? = null,
    val reference: String? = null,
)

/** Partial edit of a declared operation: null means unchanged; [clearValueDate] removes the value date. */
data class DeclaredPatch(
    val bookingDate: LocalDate? = null,
    val amountMinor: Long? = null,
    val description: String? = null,
    val valueDate: LocalDate? = null,
    val clearValueDate: Boolean = false,
    val transactionType: String? = null,
)

/** Values of the declared row that replaces an imported one; the account and currency are the imported row's. */
data class CorrectionValues(
    val bookingDate: LocalDate,
    val amountMinor: Long,
    val description: String,
    val valueDate: LocalDate? = null,
    val transactionType: String? = null,
)

/**
 * Declared facts of a personal space (ADR-0025): operations no statement shows (cash), their edition with full
 * history, exclusion and re-inclusion of any row, and the correction of an imported row by a declared one. Imported
 * facts are never modified: the database refuses it whatever this service does.
 */
@Service
class DeclaredTransactionService(
    private val jdbc: JdbcClient,
    private val guard: AccessGuard,
    private val audit: AuditService,
    private val accounts: SourceAccountService,
    private val transactions: TransactionService,
    private val product: ProductEvents,
) {

    @Transactional
    fun record(orgId: UUID, op: DeclaredOperation): TransactionView {
        val access = guard.require(orgId, Permission.TRANSACTION_RECORD)
        // Shared lock: the account cannot be archived while this operation is being recorded on it.
        val account = accounts.findAccount(orgId, op.accountId, lockForShare = true)
        val clean = validate(op.bookingDate, op.amountMinor, op.description, op.valueDate, op.transactionType)
        val reference = op.reference?.trim()?.takeIf { it.isNotEmpty() }
        if ((reference?.length ?: 0) > 140) throw ValidationException("reference exceeds 140 characters")
        op.categoryId?.let { TransactionService.checkCategoryKind(requireCategory(orgId, it), op.amountMinor) }
        val id = insertDeclared(orgId, access.userId, op.accountId, account.currency, op.bookingDate, op.valueDate, op.amountMinor,
            clean.description, clean.type, op.categoryId, reference, corrects = null)
        audit.record(AuditEntry("transaction.recorded", actorUserId = access.userId, organizationId = orgId, objectType = "transaction",
            objectId = id.toString(), metadata = mapOf("accountId" to op.accountId.toString(), "currency" to account.currency)))
        product.record(ProductEvent.OPERATION_RECORDED, orgId, access.userId, mapOf("direction" to if (op.amountMinor > 0) "IN" else "OUT"))
        return transactions.get(orgId, id)
    }

    /** Each changed field is one history row (old value, new value, author, reason) in the same transaction as the change. */
    @Transactional
    fun edit(orgId: UUID, id: UUID, expectedVersion: Long, patch: DeclaredPatch, reason: String?): TransactionView {
        val access = guard.require(orgId, Permission.TRANSACTION_RECORD)
        val current = lock(orgId, id)
        if (current.origin != TransactionOrigin.MANUAL) {
            throw ConflictException("An imported operation never changes; correct it with a declared operation instead", "IMPORTED_IS_IMMUTABLE")
        }
        refuseCancelled(current)
        if (current.excluded) throw ConflictException("Include the operation again before editing it", "EXCLUDED")
        if (current.version != expectedVersion) throw concurrent()
        val nextDate = patch.bookingDate ?: current.bookingDate
        val nextAmount = patch.amountMinor ?: current.amountMinor
        val nextValueDate = if (patch.clearValueDate) null else patch.valueDate ?: current.valueDate
        val clean = validate(nextDate, nextAmount, patch.description ?: current.description, nextValueDate,
            patch.transactionType ?: current.transactionType)
        if (current.transferId != null && (nextAmount > 0) != (current.amountMinor > 0)) {
            throw BusinessRuleException("A transfer leg keeps its direction; unlink the transfer first", "TRANSFER_LEG_DIRECTION")
        }
        if (current.transferId != null && nextAmount != current.amountMinor) checkTransferAmounts(orgId, current, nextAmount)
        // A direction change must keep the category truthful (R3): recategorize first.
        if (current.categoryId != null && (nextAmount > 0) != (current.amountMinor > 0)) {
            TransactionService.checkCategoryKind(categoryKind(orgId, current.categoryId), nextAmount)
        }
        val changes = linkedMapOf<String, Pair<String?, String?>>()
        fun track(field: String, old: Any?, new: Any?) { if (old != new) changes[field] = old?.toString() to new?.toString() }
        track("bookingDate", current.bookingDate, nextDate)
        track("valueDate", current.valueDate, nextValueDate)
        track("amountMinor", current.amountMinor, nextAmount)
        track("description", current.description, clean.description)
        track("transactionType", current.transactionType, clean.type)
        if (changes.isEmpty()) return current
        checkReason(reason)

        val n = jdbc.sql(
            """
            UPDATE financial_transaction SET booking_date = :d, value_date = :vd, amount_minor = :a, description = :desc,
                   transaction_type = :type, updated_at = now(), version = version + 1
            WHERE id = :id AND organization_id = :org AND version = :v AND origin = 'MANUAL' AND excluded_at IS NULL
            """.trimIndent(),
        ).param("d", Date.valueOf(nextDate)).param("vd", nextValueDate?.let(Date::valueOf)).param("a", nextAmount)
            .param("desc", clean.description).param("type", clean.type).param("id", id).param("org", orgId).param("v", expectedVersion).update()
        if (n == 0) throw concurrent()
        changes.forEach { (field, values) -> history(orgId, id, access.userId, field, values.first, values.second, reason) }
        audit.record(AuditEntry("transaction.edited", actorUserId = access.userId, organizationId = orgId, objectType = "transaction",
            objectId = id.toString(), metadata = mapOf("fields" to changes.keys.toList(), "fromVersion" to expectedVersion)))
        return transactions.get(orgId, id)
    }

    /** Takes a row out of every total, imported or declared. Nothing is deleted; [include] undoes it. */
    @Transactional
    fun exclude(orgId: UUID, id: UUID, expectedVersion: Long, reason: String): TransactionView {
        val access = guard.require(orgId, Permission.TRANSACTION_RECORD)
        val why = requiredReason(reason)
        val current = lock(orgId, id)
        refuseCancelled(current)
        if (current.excluded) throw ConflictException("The operation is already excluded", "ALREADY_EXCLUDED")
        if (current.transferId != null) throw BusinessRuleException("Unlink the transfer before excluding one of its legs", "TRANSFER_LEG")
        if (current.version != expectedVersion) throw concurrent()
        setExcluded(orgId, id, expectedVersion, why)
        history(orgId, id, access.userId, "excluded", "false", "true", why)
        audit.record(AuditEntry("transaction.excluded", actorUserId = access.userId, organizationId = orgId, objectType = "transaction",
            objectId = id.toString(), metadata = mapOf("origin" to current.origin.name)))
        return transactions.get(orgId, id)
    }

    /**
     * Counts an excluded row again. Refused when that would count the same money twice: an imported row while its
     * correction is active, or a correction while the row it replaces is included.
     */
    @Transactional
    fun include(orgId: UUID, id: UUID, expectedVersion: Long, reason: String?): TransactionView {
        val access = guard.require(orgId, Permission.TRANSACTION_RECORD)
        checkReason(reason)
        val current = lock(orgId, id)
        refuseCancelled(current)
        if (!current.excluded) throw ConflictException("The operation is not excluded", "NOT_EXCLUDED")
        if (current.version != expectedVersion) throw concurrent()
        if (current.correctedByTransactionId != null) {
            throw BusinessRuleException("A correction replaces this operation; exclude the correction first", "HAS_ACTIVE_CORRECTION")
        }
        current.correctsTransactionId?.let { target ->
            val targetExcluded = jdbc.sql("SELECT excluded_at IS NOT NULL FROM financial_transaction WHERE id = :t AND organization_id = :org FOR UPDATE")
                .param("t", target).param("org", orgId).query(Boolean::class.java).single()
            if (!targetExcluded) {
                throw BusinessRuleException("The operation this correction replaces is counted again; exclude it first", "CORRECTED_ROW_INCLUDED")
            }
        }
        val n = try {
            jdbc.sql(
                """
                UPDATE financial_transaction SET excluded_at = NULL, exclusion_reason = NULL, updated_at = now(), version = version + 1
                WHERE id = :id AND organization_id = :org AND version = :v AND excluded_at IS NOT NULL
                """.trimIndent(),
            ).param("id", id).param("org", orgId).param("v", expectedVersion).update()
        } catch (e: DuplicateKeyException) {
            throw BusinessRuleException("Another correction of the same operation is active", "HAS_ACTIVE_CORRECTION")
        }
        if (n == 0) throw concurrent()
        history(orgId, id, access.userId, "excluded", "true", "false", reason)
        audit.record(AuditEntry("transaction.included", actorUserId = access.userId, organizationId = orgId, objectType = "transaction",
            objectId = id.toString(), metadata = mapOf("origin" to current.origin.name)))
        return transactions.get(orgId, id)
    }

    /**
     * Replaces an imported row without touching it: the row is excluded (its source line, file and import job are
     * unchanged) and a declared row carrying the right values points to it. Returns the declared row.
     */
    @Transactional
    fun correct(orgId: UUID, importedId: UUID, expectedVersion: Long, values: CorrectionValues, reason: String): TransactionView {
        val access = guard.require(orgId, Permission.TRANSACTION_RECORD)
        val why = requiredReason(reason)
        val target = lock(orgId, importedId)
        if (target.origin != TransactionOrigin.IMPORT) {
            throw ConflictException("A declared operation is edited directly, not corrected", "EDIT_INSTEAD")
        }
        if (target.excluded) throw ConflictException("The operation is excluded; include it before correcting it", "EXCLUDED")
        if (target.transferId != null) throw BusinessRuleException("Unlink the transfer before correcting one of its legs", "TRANSFER_LEG")
        if (target.version != expectedVersion) throw concurrent()
        accounts.findAccount(orgId, target.accountId, lockForShare = true)
        val clean = validate(values.bookingDate, values.amountMinor, values.description, values.valueDate, values.transactionType)
        target.categoryId?.let { TransactionService.checkCategoryKind(categoryKind(orgId, it), values.amountMinor) }

        setExcluded(orgId, importedId, expectedVersion, why)
        history(orgId, importedId, access.userId, "excluded", "false", "true", why)
        val id = insertDeclared(orgId, access.userId, target.accountId, target.currency, values.bookingDate, values.valueDate, values.amountMinor,
            clean.description, clean.type, target.categoryId, target.internalReference, corrects = importedId)
        audit.record(AuditEntry("transaction.corrected", actorUserId = access.userId, organizationId = orgId, objectType = "transaction",
            objectId = importedId.toString(), metadata = mapOf("correctionId" to id.toString())))
        return transactions.get(orgId, id)
    }

    /**
     * Cancels a declared operation for good (D1): it is kept with its values and history, records who cancelled it,
     * when and why, and leaves every total at once. It can never be included, edited or cancelled again. A transfer
     * leg is cancelled with its transfer; an imported operation is excluded or corrected instead.
     */
    @Transactional
    fun cancel(orgId: UUID, id: UUID, expectedVersion: Long, reason: String): TransactionView {
        val access = guard.require(orgId, Permission.TRANSACTION_RECORD)
        val why = requiredReason(reason)
        val current = lock(orgId, id)
        if (current.cancelledAt != null) throw ConflictException("The operation is already cancelled", "ALREADY_CANCELLED")
        if (current.origin != TransactionOrigin.MANUAL) {
            throw ConflictException("An imported operation is excluded or corrected, never cancelled", "IMPORTED_NOT_CANCELLABLE")
        }
        if (current.transferId != null) throw BusinessRuleException("Cancel the transfer this operation belongs to", "TRANSFER_LEG")
        if (current.version != expectedVersion) throw concurrent()
        markCancelled(orgId, id, access.userId, why, expectedVersion)
        audit.record(AuditEntry("transaction.cancelled", actorUserId = access.userId, organizationId = orgId, objectType = "transaction",
            objectId = id.toString(), metadata = mapOf("fromVersion" to expectedVersion)))
        return transactions.get(orgId, id)
    }

    /**
     * Cancels one leg of a transfer being cancelled. Internal: the caller holds the transfer lock and has already
     * marked the transfer cancelled, which is what lets the database exclude a leg.
     */
    internal fun cancelTransferLeg(orgId: UUID, id: UUID, actor: UUID, reason: String) {
        val current = lock(orgId, id)
        markCancelled(orgId, id, actor, reason, current.version)
    }

    // ---------------------------------------------------------------- internals

    /** Same instant for both marks: a cancelled row is excluded from the moment it is cancelled, never in between. */
    private fun markCancelled(orgId: UUID, id: UUID, actor: UUID, reason: String, version: Long) {
        val n = jdbc.sql(
            """
            UPDATE financial_transaction
               SET cancelled_at = now(), cancelled_by = :u, cancellation_reason = :r,
                   excluded_at = coalesce(excluded_at, now()), exclusion_reason = coalesce(exclusion_reason, :r),
                   updated_at = now(), version = version + 1
            WHERE id = :id AND organization_id = :org AND version = :v AND origin = 'MANUAL' AND cancelled_at IS NULL
            """.trimIndent(),
        ).param("u", actor).param("r", reason).param("id", id).param("org", orgId).param("v", version).update()
        if (n == 0) throw concurrent()
        history(orgId, id, actor, "cancelled", "false", "true", reason)
    }

    private fun refuseCancelled(t: TransactionView) {
        if (t.cancelledAt != null) throw ConflictException("A cancelled operation never changes", "CANCELLED")
    }

    private data class Clean(val description: String, val type: String?)

    private fun validate(date: LocalDate, amount: Long, description: String, valueDate: LocalDate?, type: String?): Clean {
        val today = LocalDate.now(ZONE)
        if (date.isBefore(EARLIEST) || date.isAfter(today.plusDays(1))) {
            throw ValidationException("bookingDate must be between $EARLIEST and today", code = "INVALID_DATE")
        }
        if (valueDate != null && (valueDate.isBefore(EARLIEST) || valueDate.isAfter(today.plusDays(LATEST_VALUE_DAYS)))) {
            throw ValidationException("valueDate is out of range", code = "INVALID_DATE")
        }
        if (amount == 0L) throw ValidationException("amountMinor must not be zero", code = "INVALID_AMOUNT")
        if (amount > MAX_AMOUNT || amount < -MAX_AMOUNT) throw ValidationException("amountMinor is out of range", code = "INVALID_AMOUNT")
        val desc = description.trim().replace(Regex("\\s+"), " ")
        if (desc.isEmpty() || desc.length > 500) throw ValidationException("description must be 1-500 characters")
        val cleanType = type?.trim()?.takeIf { it.isNotEmpty() }
        if ((cleanType?.length ?: 0) > 60) throw ValidationException("transactionType exceeds 60 characters")
        return Clean(desc, cleanType)
    }

    /** Same-currency transfer: after the edit, what arrives still cannot exceed what left (the rest is a fee). */
    private fun checkTransferAmounts(orgId: UUID, leg: TransactionView, nextAmount: Long) {
        val other = jdbc.sql(
            """
            SELECT t.amount_minor, t.currency FROM transfer x
            JOIN financial_transaction t ON t.id = CASE WHEN x.outgoing_transaction_id = :id THEN x.incoming_transaction_id ELSE x.outgoing_transaction_id END
            WHERE x.organization_id = :org AND (x.outgoing_transaction_id = :id OR x.incoming_transaction_id = :id)
            """.trimIndent(),
        ).param("id", leg.id).param("org", orgId).query { rs, _ -> rs.getLong(1) to rs.getString(2) }.single()
        if (other.second != leg.currency) return
        val (sent, received) = if (nextAmount < 0) -nextAmount to other.first else -other.first to nextAmount
        if (received > sent) throw BusinessRuleException("More cannot arrive than left in the same currency", "TRANSFER_AMOUNT_MISMATCH")
    }

    /** An active category of the space; returns its kind. */
    private fun requireCategory(orgId: UUID, categoryId: UUID): String =
        jdbc.sql("SELECT kind FROM transaction_category WHERE id = :c AND organization_id = :org AND archived_at IS NULL")
            .param("c", categoryId).param("org", orgId).query(String::class.java).optional().orElseThrow { NotFoundException("Category not found") }

    /** Kind of a category a row already carries, archived or not. */
    private fun categoryKind(orgId: UUID, categoryId: UUID): String =
        jdbc.sql("SELECT kind FROM transaction_category WHERE id = :c AND organization_id = :org")
            .param("c", categoryId).param("org", orgId).query(String::class.java).single()

    @Suppress("LongParameterList")
    private fun insertDeclared(
        orgId: UUID, actor: UUID, accountId: UUID, currency: String, date: LocalDate, valueDate: LocalDate?, amount: Long,
        description: String, type: String?, categoryId: UUID?, reference: String?, corrects: UUID?,
    ): UUID {
        val id = UUID.randomUUID()
        // The first declaration, kept as the row's original data: what was said, before any later edit.
        val declared = mapOf(
            "declaredBy" to actor.toString(), "bookingDate" to date.toString(), "valueDate" to valueDate?.toString(),
            "amountMinor" to amount, "currency" to currency, "description" to description, "transactionType" to type,
            "correctsTransactionId" to corrects?.toString(),
        )
        try {
            jdbc.sql(
                """
                INSERT INTO financial_transaction (id, organization_id, account_id, origin, recorded_by, booking_date, value_date, amount_minor,
                       currency, description, transaction_type, dedup_fingerprint, original_data, category_id, internal_reference, corrects_transaction_id)
                VALUES (:id, :org, :acc, 'MANUAL', :by, :d, :vd, :a, :cur, :desc, :type, :fp, CAST(:orig AS jsonb), :cat, :ref, :corr)
                """.trimIndent(),
            ).param("id", id).param("org", orgId).param("acc", accountId).param("by", actor).param("d", Date.valueOf(date))
                .param("vd", valueDate?.let(Date::valueOf)).param("a", amount).param("cur", currency).param("desc", description)
                .param("type", type).param("fp", Hashing.sha256Hex("manual:$id")).param("orig", Json.write(declared))
                .param("cat", categoryId).param("ref", reference).param("corr", corrects).update()
        } catch (e: DuplicateKeyException) {
            throw BusinessRuleException("The operation already has an active correction", "HAS_ACTIVE_CORRECTION")
        }
        return id
    }

    /** Row lock first, so concurrent edits, exclusions and transfer links of the same row are serialized. */
    private fun lock(orgId: UUID, id: UUID): TransactionView {
        jdbc.sql("SELECT id FROM financial_transaction WHERE id = :id AND organization_id = :org FOR UPDATE")
            .param("id", id).param("org", orgId).query(UUID::class.java).optional().orElseThrow { NotFoundException("Transaction not found") }
        return transactions.get(orgId, id)
    }

    private fun setExcluded(orgId: UUID, id: UUID, version: Long, reason: String) {
        val n = jdbc.sql(
            """
            UPDATE financial_transaction SET excluded_at = now(), exclusion_reason = :r, updated_at = now(), version = version + 1
            WHERE id = :id AND organization_id = :org AND version = :v AND excluded_at IS NULL
            """.trimIndent(),
        ).param("r", reason).param("id", id).param("org", orgId).param("v", version).update()
        if (n == 0) throw concurrent()
    }

    private fun history(orgId: UUID, id: UUID, actor: UUID, field: String, old: String?, new: String?, reason: String?) {
        jdbc.sql("INSERT INTO transaction_change (organization_id, transaction_id, actor_user_id, field, old_value, new_value, reason) VALUES (:org, :id, :a, :f, :o, :n, :r)")
            .param("org", orgId).param("id", id).param("a", actor).param("f", field).param("o", old).param("n", new)
            .param("r", reason?.trim()?.takeIf { it.isNotEmpty() }).update()
    }

    private fun checkReason(reason: String?) {
        if ((reason?.trim()?.length ?: 0) > 500) throw ValidationException("reason exceeds 500 characters")
    }

    private fun requiredReason(reason: String): String {
        val r = reason.trim()
        if (r.length < 3 || r.length > 500) throw ValidationException("reason must be 3-500 characters", code = "REASON_REQUIRED")
        return r
    }

    private fun concurrent() = ConflictException("The transaction was modified concurrently. Reload and retry.", "CONCURRENT_MODIFICATION")

    companion object {
        private val ZONE: ZoneId = ZoneId.of("Africa/Lome")
        private val EARLIEST: LocalDate = LocalDate.of(2000, 1, 1)
        private const val LATEST_VALUE_DAYS = 31L
        /** 10^15 minor units: far above any personal amount, far below the BIGINT range, so sums stay exact. */
        const val MAX_AMOUNT = 1_000_000_000_000_000L
    }
}
