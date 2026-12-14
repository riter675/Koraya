package com.fincore.personal.application

import com.fincore.audit.application.AuditEntry
import com.fincore.audit.application.AuditService
import com.fincore.authorization.AccessGuard
import com.fincore.authorization.Permission
import com.fincore.financialdata.application.SourceAccountService
import com.fincore.shared.domain.BusinessRuleException
import com.fincore.shared.domain.ConflictException
import com.fincore.shared.domain.NotFoundException
import com.fincore.shared.domain.ValidationException
import com.fincore.transactions.application.TransactionOrigin
import com.fincore.transactions.application.TransactionService
import com.fincore.transactions.application.TransactionView
import org.springframework.dao.DataIntegrityViolationException
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/**
 * Money moved between two accounts of the same space. [receivedAmountMinor] defaults to [amountMinor] when both
 * accounts share a currency and is required otherwise (no exchange rate is ever invented).
 */
data class TransferInput(
    val fromAccountId: UUID,
    val toAccountId: UUID,
    val amountMinor: Long,
    val bookingDate: LocalDate,
    val receivedAmountMinor: Long? = null,
    val description: String? = null,
)

/**
 * [feeMinor]: for a same-currency transfer, what left one account and never arrived on the other (an operator fee);
 * it is an expense. Null across currencies, where the difference is a conversion that cannot be valued without a rate.
 */
data class TransferView(
    val id: UUID,
    val outgoing: TransactionView,
    val incoming: TransactionView,
    val feeMinor: Long?,
    val createdAt: Instant,
    /** Set once cancelled (D1): the transfer and both legs are kept and count nowhere. */
    val cancelledAt: Instant? = null,
    val cancellationReason: String? = null,
    /** The cancelled transfer this one corrects, and the transfer that corrected this one. */
    val replacesTransferId: UUID? = null,
    val replacedByTransferId: UUID? = null,
)

/**
 * Transfers between the owner's own accounts (ADR-0025). A transfer changes each account's balance and never the
 * income or expenses: the overview leaves both legs out and counts only a same-currency fee. Legs can be declared
 * here in one step, or be two existing operations (imported or declared) linked after the fact.
 */
@Service
class TransferService(
    private val jdbc: JdbcClient,
    private val guard: AccessGuard,
    private val audit: AuditService,
    private val accounts: SourceAccountService,
    private val declared: DeclaredTransactionService,
    private val transactions: TransactionService,
) {

    @Transactional
    fun create(orgId: UUID, input: TransferInput): TransferView = create(orgId, input, replaces = null)

    private fun create(orgId: UUID, input: TransferInput, replaces: UUID?): TransferView {
        val access = guard.require(orgId, Permission.TRANSACTION_RECORD)
        if (input.fromAccountId == input.toAccountId) throw ValidationException("A transfer links two different accounts", code = "SAME_ACCOUNT")
        if (input.amountMinor <= 0) throw ValidationException("amountMinor must be positive", code = "INVALID_AMOUNT")
        val from = accounts.findAccount(orgId, input.fromAccountId)
        val to = accounts.findAccount(orgId, input.toAccountId)
        val received = when {
            input.receivedAmountMinor != null -> input.receivedAmountMinor
            from.currency == to.currency -> input.amountMinor
            else -> throw ValidationException("receivedAmountMinor is required between ${from.currency} and ${to.currency}", code = "RECEIVED_AMOUNT_REQUIRED")
        }
        checkAmounts(from.currency, to.currency, input.amountMinor, received)
        val label = input.description?.trim()?.takeIf { it.isNotEmpty() } ?: "Virement entre comptes"
        val out = declared.record(orgId, DeclaredOperation(input.fromAccountId, input.bookingDate, -input.amountMinor, label, transactionType = TRANSFER_TYPE))
        val inc = declared.record(orgId, DeclaredOperation(input.toAccountId, input.bookingDate, received, label, transactionType = TRANSFER_TYPE))
        return link(orgId, access.userId, out.id, inc.id, if (replaces == null) "transfer.created" else "transfer.replaced", replaces)
    }

    /**
     * Cancels a transfer for good (D1): the transfer and both of its declared legs are kept, marked with who cancelled
     * them, when and why, and leave every balance and total at once, atomically. A transfer with an imported leg is
     * unlinked instead: an imported operation is never cancelled.
     */
    @Transactional
    fun cancel(orgId: UUID, id: UUID, reason: String): TransferView {
        val access = guard.require(orgId, Permission.TRANSACTION_RECORD)
        val why = reason.trim()
        if (why.length < 3 || why.length > 500) throw ValidationException("reason must be 3-500 characters", code = "REASON_REQUIRED")
        val row = lockTransfer(orgId, id)
        if (row.cancelledAt != null) throw ConflictException("The transfer is already cancelled", "ALREADY_CANCELLED")
        val legs = listOf(row.outgoing, row.incoming).map { transactions.get(orgId, it) }
        if (legs.any { it.origin != TransactionOrigin.MANUAL }) {
            throw ConflictException("A transfer with an imported operation is unlinked, not cancelled", "IMPORTED_LEG")
        }
        // The transfer first: the database lets a leg be excluded only once its transfer is cancelled.
        jdbc.sql("UPDATE transfer SET cancelled_at = now(), cancelled_by = :u, cancellation_reason = :r WHERE id = :id AND organization_id = :org AND cancelled_at IS NULL")
            .param("u", access.userId).param("r", why).param("id", id).param("org", orgId).update()
        listOf(row.outgoing, row.incoming).sorted().forEach { declared.cancelTransferLeg(orgId, it, access.userId, why) }
        audit.record(AuditEntry("transfer.cancelled", actorUserId = access.userId, organizationId = orgId, objectType = "transfer",
            objectId = id.toString(), metadata = mapOf("outgoingTransactionId" to row.outgoing.toString(), "incomingTransactionId" to row.incoming.toString())))
        return get(orgId, id)
    }

    /**
     * Corrects a transfer after validation (D1): the old one is cancelled ("Corrigé", or [reason]) and the new one is
     * recorded pointing to it, in one transaction: either both happen or neither.
     */
    @Transactional
    fun replace(orgId: UUID, id: UUID, input: TransferInput, reason: String?): TransferView {
        guard.require(orgId, Permission.TRANSACTION_RECORD)
        cancel(orgId, id, reason?.trim()?.takeIf { it.isNotEmpty() } ?: "Corrigé")
        return create(orgId, input, replaces = id)
    }

    @Transactional(readOnly = true)
    fun get(orgId: UUID, id: UUID): TransferView {
        guard.require(orgId, Permission.TRANSACTION_READ)
        return jdbc.sql("$SELECT WHERE x.id = :id AND x.organization_id = :org").param("id", id).param("org", orgId)
            .query { rs, _ -> row(rs) }.optional().orElseThrow { NotFoundException("Transfer not found") }.let { view(orgId, it) }
    }

    @Transactional
    fun linkExisting(orgId: UUID, outgoingId: UUID, incomingId: UUID): TransferView {
        val access = guard.require(orgId, Permission.TRANSACTION_RECORD)
        if (outgoingId == incomingId) throw ValidationException("A transfer links two different operations", code = "SAME_TRANSACTION")
        // Both rows locked in a stable order: a concurrent exclusion, edit or second link waits, then sees this one.
        listOf(outgoingId, incomingId).sorted().forEach { id ->
            jdbc.sql("SELECT id FROM financial_transaction WHERE id = :id AND organization_id = :org FOR UPDATE")
                .param("id", id).param("org", orgId).query(UUID::class.java).optional().orElseThrow { NotFoundException("Transaction not found") }
        }
        val out = transactions.get(orgId, outgoingId)
        val inc = transactions.get(orgId, incomingId)
        if (out.amountMinor >= 0 || inc.amountMinor <= 0) {
            throw BusinessRuleException("A transfer goes from a debit to a credit", "TRANSFER_DIRECTION")
        }
        if (out.accountId == inc.accountId) throw BusinessRuleException("A transfer links two different accounts", "SAME_ACCOUNT")
        if (out.excluded || inc.excluded) throw BusinessRuleException("An excluded operation cannot be part of a transfer", "EXCLUDED")
        if (out.transferId != null || inc.transferId != null) throw ConflictException("An operation is a leg of one transfer at most", "ALREADY_LINKED")
        checkAmounts(out.currency, inc.currency, -out.amountMinor, inc.amountMinor)
        return link(orgId, access.userId, outgoingId, incomingId, "transfer.linked")
    }

    /** Removes the link only: both operations stay, and from then on count as ordinary income and expense. */
    @Transactional
    fun unlink(orgId: UUID, id: UUID) {
        val access = guard.require(orgId, Permission.TRANSACTION_RECORD)
        if (lockTransfer(orgId, id).cancelledAt != null) {
            throw ConflictException("A cancelled transfer is kept in the history; it cannot be unlinked", "CANCELLED")
        }
        val legs = jdbc.sql("DELETE FROM transfer WHERE id = :id AND organization_id = :org RETURNING outgoing_transaction_id, incoming_transaction_id")
            .param("id", id).param("org", orgId).query { rs, _ -> rs.getObject(1, UUID::class.java) to rs.getObject(2, UUID::class.java) }
            .optional().orElseThrow { NotFoundException("Transfer not found") }
        audit.record(AuditEntry("transfer.unlinked", actorUserId = access.userId, organizationId = orgId, objectType = "transfer",
            objectId = id.toString(), metadata = mapOf("outgoingTransactionId" to legs.first.toString(), "incomingTransactionId" to legs.second.toString())))
    }

    @Transactional(readOnly = true)
    fun list(orgId: UUID, limit: Int = 200): List<TransferView> {
        guard.require(orgId, Permission.TRANSACTION_READ)
        return jdbc.sql(
            """
            $SELECT JOIN financial_transaction o ON o.id = x.outgoing_transaction_id
            WHERE x.organization_id = :org ORDER BY o.booking_date DESC, x.created_at DESC LIMIT :limit
            """.trimIndent(),
        ).param("org", orgId).param("limit", limit.coerceIn(1, 500)).query { rs, _ -> row(rs) }.list().map { view(orgId, it) }
    }

    private data class Row(
        val id: UUID, val outgoing: UUID, val incoming: UUID, val createdAt: Instant,
        val cancelledAt: Instant? = null, val cancellationReason: String? = null, val replaces: UUID? = null, val replacedBy: UUID? = null,
    )

    private fun row(rs: java.sql.ResultSet) = Row(
        rs.getObject("id", UUID::class.java), rs.getObject("outgoing_transaction_id", UUID::class.java),
        rs.getObject("incoming_transaction_id", UUID::class.java), rs.getTimestamp("created_at").toInstant(),
        rs.getTimestamp("cancelled_at")?.toInstant(), rs.getString("cancellation_reason"),
        rs.getObject("replaces_transfer_id", UUID::class.java), rs.getObject("replaced_by", UUID::class.java),
    )

    /** Row lock on the transfer: a concurrent cancellation, replacement or unlink waits, then sees this one's outcome. */
    private fun lockTransfer(orgId: UUID, id: UUID): Row =
        jdbc.sql("$SELECT WHERE x.id = :id AND x.organization_id = :org FOR UPDATE OF x").param("id", id).param("org", orgId)
            .query { rs, _ -> row(rs) }.optional().orElseThrow { NotFoundException("Transfer not found") }

    private fun link(orgId: UUID, actor: UUID, outgoingId: UUID, incomingId: UUID, action: String, replaces: UUID? = null): TransferView {
        val id = UUID.randomUUID()
        try {
            jdbc.sql(
                """
                INSERT INTO transfer (id, organization_id, outgoing_transaction_id, incoming_transaction_id, created_by, replaces_transfer_id)
                VALUES (:id, :org, :o, :i, :by, :rep)
                """.trimIndent(),
            ).param("id", id).param("org", orgId).param("o", outgoingId).param("i", incomingId).param("by", actor).param("rep", replaces).update()
        } catch (e: DataIntegrityViolationException) {
            // The database guard (unique legs, shape trigger) caught what a concurrent request changed meanwhile.
            throw ConflictException("An operation is a leg of one transfer at most", "ALREADY_LINKED")
        }
        audit.record(AuditEntry(action, actorUserId = actor, organizationId = orgId, objectType = "transfer", objectId = id.toString(),
            metadata = mapOf("outgoingTransactionId" to outgoingId.toString(), "incomingTransactionId" to incomingId.toString(),
                "replacesTransferId" to replaces?.toString())))
        return view(orgId, Row(id, outgoingId, incomingId, Instant.now(), replaces = replaces))
    }

    private fun view(orgId: UUID, r: Row): TransferView {
        val out = transactions.get(orgId, r.outgoing)
        val inc = transactions.get(orgId, r.incoming)
        val fee = if (out.currency == inc.currency) -out.amountMinor - inc.amountMinor else null
        return TransferView(r.id, out, inc, fee, r.createdAt, r.cancelledAt, r.cancellationReason, r.replaces, r.replacedBy)
    }

    /** Same currency: what arrives can be less than what left (a fee), never more. Each amount stays within range. */
    private fun checkAmounts(fromCurrency: String, toCurrency: String, sent: Long, received: Long) {
        if (received <= 0 || received > DeclaredTransactionService.MAX_AMOUNT || sent > DeclaredTransactionService.MAX_AMOUNT) {
            throw ValidationException("Transfer amounts are out of range", code = "INVALID_AMOUNT")
        }
        if (fromCurrency == toCurrency && received > sent) {
            throw BusinessRuleException("More cannot arrive than left in the same currency", "TRANSFER_AMOUNT_MISMATCH")
        }
    }

    companion object {
        const val TRANSFER_TYPE = "TRANSFER"
        private const val SELECT = """
            SELECT x.id, x.outgoing_transaction_id, x.incoming_transaction_id, x.created_at, x.cancelled_at, x.cancellation_reason,
                   x.replaces_transfer_id, (SELECT r.id FROM transfer r WHERE r.replaces_transfer_id = x.id) AS replaced_by
            FROM transfer x"""
    }
}
