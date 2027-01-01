package com.fincore.expenses.application

import com.fincore.shared.events.ProductEvents
import com.fincore.shared.events.ProductEvent
import com.fincore.shared.events.IntegrationEvents
import com.fincore.audit.application.AuditEntry
import com.fincore.audit.application.AuditOutcome
import com.fincore.audit.application.AuditService
import com.fincore.authorization.AccessGuard
import com.fincore.authorization.OrgAccess
import com.fincore.authorization.Permission
import com.fincore.authorization.Role
import com.fincore.notifications.PushOutbox
import com.fincore.notifications.PushTemplate
import com.fincore.expenses.domain.ExpenseAction
import com.fincore.expenses.domain.ExpenseStatus
import com.fincore.shared.domain.BusinessRuleException
import com.fincore.shared.domain.ConflictException
import com.fincore.shared.domain.CurrencyCodes
import com.fincore.shared.domain.ForbiddenException
import com.fincore.shared.domain.Money
import com.fincore.shared.domain.NotFoundException
import com.fincore.shared.domain.ValidationException
import com.fincore.shared.paging.PageRequest
import com.fincore.shared.paging.PageResponse
import org.springframework.dao.DuplicateKeyException
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.math.BigDecimal
import java.sql.ResultSet
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

data class ExpenseView(
    val id: UUID, val status: ExpenseStatus, val description: String, val amountMinor: Long, val currency: String,
    val expenseDate: LocalDate, val dueDate: LocalDate?, val invoiceReference: String?,
    val supplierId: UUID?, val supplierName: String?, val categoryId: UUID?, val categoryName: String?,
    val createdBy: UUID, val createdAt: Instant, val submittedAt: Instant?,
    val decidedBy: UUID?, val decidedAt: Instant?, val decisionReason: String?, val budgetOverride: Boolean,
    val paidOn: LocalDate?, val paymentReference: String?, val paymentTransactionId: UUID?, val paymentRecordedBy: UUID?,
    val version: Long, val receiptCount: Int = 0,
)

data class ExpenseInput(
    val description: String?, val amount: BigDecimal?, val currency: String?, val expenseDate: LocalDate?, val dueDate: LocalDate?,
    val invoiceReference: String?, val supplierId: UUID?, val categoryId: UUID?,
)

data class ExpenseFilter(
    val status: ExpenseStatus? = null, val supplierId: UUID? = null, val categoryId: UUID? = null,
    val from: LocalDate? = null, val to: LocalDate? = null, val mine: Boolean = false,
)

data class PaymentRecord(val paidOn: LocalDate, val paymentReference: String?, val transactionId: UUID?)

@Service
class ExpenseService(
    private val jdbc: JdbcClient,
    private val guard: AccessGuard,
    private val audit: AuditService,
    private val suppliers: SupplierService,
    private val budgets: BudgetService,
    private val clock: Clock,
    private val events: IntegrationEvents,
    private val push: PushOutbox,
    private val product: ProductEvents,
) {
    /** Mobile notification to [userIds]; generic text only, the app loads the expense itself (ADR-0023). */
    private fun notify(orgId: UUID, template: PushTemplate, id: UUID, userIds: Collection<UUID>) =
        push.enqueue(template, orgId, userIds, mapOf("organizationId" to orgId.toString(), "expenseId" to id.toString()))

    /** Usage measurement: how long a decision took, in ranges; never the amount nor the expense. */
    private fun decided(orgId: UUID, actor: UUID, decision: String, submittedAt: Instant?) {
        val days = submittedAt?.let { java.time.Duration.between(it, clock.instant()).toDays() } ?: 0
        product.record(ProductEvent.EXPENSE_DECIDED, orgId, actor, mapOf("decision" to decision,
            "delay" to when { days < 1 -> "SAME_DAY"; days < 3 -> "WITHIN_3_DAYS"; days < 7 -> "WITHIN_7_DAYS"; else -> "LONGER" }))
    }

    /** Active members allowed to decide on expenses, the author excluded (four-eyes). */
    private fun approvers(orgId: UUID, author: UUID): List<UUID> =
        jdbc.sql("SELECT user_id, role FROM organization_member WHERE organization_id = :org AND status = 'ACTIVE' AND user_id <> :author")
            .param("org", orgId).param("author", author)
            .query { rs, _ -> rs.getObject(1, UUID::class.java) to rs.getString(2) }.list()
            .filter { (_, role) -> Role.entries.firstOrNull { it.name == role }?.has(Permission.EXPENSE_APPROVE) == true }
            .map { it.first }

    /** Webhook payload: identifiers, status and amounts only (no description, no personal data). */
    private fun announce(orgId: UUID, type: String, id: UUID): ExpenseView {
        val e = load(orgId, id)
        events.publish(orgId, type, mapOf(
            "expenseId" to e.id.toString(), "status" to e.status.name, "amountMinor" to e.amountMinor, "currency" to e.currency,
            "expenseDate" to e.expenseDate.toString(), "categoryId" to e.categoryId?.toString(), "supplierId" to e.supplierId?.toString(),
            "paidOn" to e.paidOn?.toString(), "paymentTransactionId" to e.paymentTransactionId?.toString(),
        ))
        return e
    }

    @Transactional
    fun create(orgId: UUID, input: ExpenseInput): ExpenseView {
        val access = guard.require(orgId, Permission.EXPENSE_CREATE)
        val v = validate(orgId, input)
        val id = UUID.randomUUID()
        jdbc.sql(
            """
            INSERT INTO expense (id, organization_id, supplier_id, category_id, description, amount_minor, currency, expense_date, due_date,
                                 invoice_reference, status, created_by)
            VALUES (:id, :org, :sup, :cat, :d, :amt, :cur, :ed, :dd, :inv, 'DRAFT', :u)
            """.trimIndent(),
        ).param("id", id).param("org", orgId).param("sup", v.supplierId).param("cat", v.categoryId).param("d", v.description)
            .param("amt", v.amountMinor).param("cur", v.currency).param("ed", v.expenseDate).param("dd", v.dueDate)
            .param("inv", v.invoiceReference).param("u", access.userId).update()
        audit.record(AuditEntry("expense.created", actorUserId = access.userId, organizationId = orgId, objectType = "expense", objectId = id.toString(),
            metadata = mapOf("amountMinor" to v.amountMinor, "currency" to v.currency, "supplierId" to v.supplierId?.toString())))
        return load(orgId, id)
    }

    /** Only DRAFT expenses are editable, only by their author, and only at the version the client read. */
    @Transactional
    fun update(orgId: UUID, id: UUID, expectedVersion: Long, patch: ExpenseInput): ExpenseView {
        val access = guard.require(orgId, Permission.EXPENSE_CREATE)
        val current = load(orgId, id)
        if (current.createdBy != access.userId) throw ForbiddenException("Only the author can edit a draft expense")
        if (!current.status.editable) throw ConflictException("Only draft expenses can be edited", "INVALID_EXPENSE_STATE")
        val merged = ExpenseInput(
            description = patch.description ?: current.description,
            amount = patch.amount ?: BigDecimal.valueOf(current.amountMinor).movePointLeft(CurrencyCodes.minorDigits(current.currency)),
            currency = patch.currency ?: current.currency,
            expenseDate = patch.expenseDate ?: current.expenseDate,
            dueDate = patch.dueDate ?: current.dueDate,
            invoiceReference = patch.invoiceReference ?: current.invoiceReference,
            supplierId = patch.supplierId ?: current.supplierId,
            categoryId = patch.categoryId ?: current.categoryId,
        )
        val v = validate(orgId, merged)
        val n = jdbc.sql(
            """
            UPDATE expense SET supplier_id = :sup, category_id = :cat, description = :d, amount_minor = :amt, currency = :cur,
                   expense_date = :ed, due_date = :dd, invoice_reference = :inv, updated_at = now(), version = version + 1
            WHERE id = :id AND organization_id = :org AND status = 'DRAFT' AND version = :v
            """.trimIndent(),
        ).param("sup", v.supplierId).param("cat", v.categoryId).param("d", v.description).param("amt", v.amountMinor).param("cur", v.currency)
            .param("ed", v.expenseDate).param("dd", v.dueDate).param("inv", v.invoiceReference).param("id", id).param("org", orgId)
            .param("v", expectedVersion).update()
        if (n == 0) throw ConflictException("The expense was modified concurrently. Reload and retry.", "CONCURRENT_MODIFICATION")
        audit.record(AuditEntry("expense.updated", actorUserId = access.userId, organizationId = orgId, objectType = "expense", objectId = id.toString(),
            metadata = mapOf("amountMinor" to (current.amountMinor to v.amountMinor).toString(), "currency" to v.currency)))
        return load(orgId, id)
    }

    @Transactional
    fun submit(orgId: UUID, id: UUID): ExpenseView {
        val access = guard.require(orgId, Permission.EXPENSE_CREATE)
        val current = load(orgId, id)
        if (current.createdBy != access.userId) throw ForbiddenException("Only the author can submit an expense")
        transition(orgId, id, ExpenseAction.SUBMIT, "submitted_at = now()")
        audit.record(AuditEntry("expense.submitted", actorUserId = access.userId, organizationId = orgId, objectType = "expense", objectId = id.toString()))
        notify(orgId, PushTemplate.EXPENSE_SUBMITTED, id, approvers(orgId, current.createdBy))
        product.record(ProductEvent.EXPENSE_SUBMITTED, orgId, access.userId)
        return announce(orgId, "expense.submitted", id)
    }

    /**
     * Approves a submitted expense. Four-eyes: the author cannot approve (also enforced by a DB
     * CHECK). If the expense would take its budget above the limit, approval requires an explicit
     * override with a reason; the budget row is locked so concurrent approvals cannot both slip
     * under the limit.
     */
    @Transactional
    fun approve(orgId: UUID, id: UUID, acknowledgeBudgetOverrun: Boolean, reason: String?): ExpenseView {
        val access = guard.require(orgId, Permission.EXPENSE_APPROVE)
        val current = load(orgId, id)
        requireNotAuthor(access, current, orgId, "approve")
        if (!ExpenseAction.APPROVE.allowedFrom(current.status)) throw invalidState(current.status, ExpenseAction.APPROVE)
        var override = false
        if (current.categoryId != null) {
            val covering = budgets.lockCovering(orgId, current.categoryId, current.currency, current.expenseDate)
            if (covering != null && covering.second.wouldExceed(current.amountMinor)) {
                if (!acknowledgeBudgetOverrun) {
                    throw BusinessRuleException(
                        "Approving this expense exceeds budget ${covering.first.id} (remaining ${covering.second.remainingMinor} minor units). " +
                            "Resend with acknowledgeBudgetOverrun=true and a reason to override.",
                        "BUDGET_EXCEEDED",
                    )
                }
                if (reason.isNullOrBlank() || reason.trim().length < 10) {
                    throw ValidationException("A budget override needs a reason of at least 10 characters", code = "REASON_REQUIRED")
                }
                override = true
            }
        }
        transition(orgId, id, ExpenseAction.APPROVE, "decided_by = :actor, decided_at = now(), decision_reason = :reason, budget_override = :ovr",
            mapOf("actor" to access.userId, "reason" to reason?.trim()?.take(500), "ovr" to override))
        audit.record(AuditEntry("expense.approved", actorUserId = access.userId, organizationId = orgId, objectType = "expense", objectId = id.toString(),
            metadata = mapOf("amountMinor" to current.amountMinor, "currency" to current.currency, "budgetOverride" to override)))
        notify(orgId, PushTemplate.EXPENSE_APPROVED, id, listOf(current.createdBy))
        decided(orgId, access.userId, "APPROVED", current.submittedAt)
        return announce(orgId, "expense.approved", id)
    }

    @Transactional
    fun reject(orgId: UUID, id: UUID, reason: String?): ExpenseView {
        val access = guard.require(orgId, Permission.EXPENSE_APPROVE)
        val clean = reason?.trim()
        if (clean.isNullOrEmpty() || clean.length < 10 || clean.length > 500) {
            throw ValidationException("A rejection reason of 10-500 characters is required", code = "REASON_REQUIRED")
        }
        val current = load(orgId, id)
        requireNotAuthor(access, current, orgId, "reject")
        transition(orgId, id, ExpenseAction.REJECT, "decided_by = :actor, decided_at = now(), decision_reason = :reason",
            mapOf("actor" to access.userId, "reason" to clean))
        audit.record(AuditEntry("expense.rejected", actorUserId = access.userId, organizationId = orgId, objectType = "expense", objectId = id.toString()))
        notify(orgId, PushTemplate.EXPENSE_REJECTED, id, listOf(current.createdBy))
        decided(orgId, access.userId, "REJECTED", current.submittedAt)
        return announce(orgId, "expense.rejected", id)
    }

    /** The author may cancel their own draft/submitted expense; an approver may cancel any. */
    @Transactional
    fun cancel(orgId: UUID, id: UUID): ExpenseView {
        val access = guard.require(orgId, Permission.EXPENSE_CREATE)
        val current = load(orgId, id)
        if (current.createdBy != access.userId && !access.can(Permission.EXPENSE_APPROVE)) {
            throw ForbiddenException("Only the author or an approver can cancel an expense")
        }
        transition(orgId, id, ExpenseAction.CANCEL, "")
        audit.record(AuditEntry("expense.cancelled", actorUserId = access.userId, organizationId = orgId, objectType = "expense", objectId = id.toString()))
        return load(orgId, id)
    }

    /**
     * Records that an approved expense was paid OUTSIDE the platform. Nothing is executed. The
     * optional [PaymentRecord.transactionId] links the imported bank debit that evidences the
     * payment; it must be a debit of exactly the expense amount in the same currency, and can
     * evidence only one expense (unique index).
     */
    @Transactional
    fun recordPayment(orgId: UUID, id: UUID, payment: PaymentRecord): ExpenseView {
        val access = guard.require(orgId, Permission.EXPENSE_RECORD_PAYMENT)
        val current = load(orgId, id)
        if (!ExpenseAction.RECORD_PAYMENT.allowedFrom(current.status)) throw invalidState(current.status, ExpenseAction.RECORD_PAYMENT)
        val today = LocalDate.now(clock)
        if (payment.paidOn.isAfter(today)) throw ValidationException("paidOn cannot be in the future", code = "INVALID_DATE")
        if (payment.paidOn.isBefore(current.expenseDate.minusYears(1))) throw ValidationException("paidOn is implausibly early", code = "INVALID_DATE")
        val ref = payment.paymentReference?.trim()?.takeIf { it.isNotEmpty() }
        if (ref != null && ref.length > 140) throw ValidationException("paymentReference must be at most 140 characters")
        if (payment.transactionId != null) {
            val tx = jdbc.sql("SELECT amount_minor, currency FROM financial_transaction WHERE id = :t AND organization_id = :org")
                .param("t", payment.transactionId).param("org", orgId)
                .query { rs, _ -> rs.getLong(1) to rs.getString(2) }.optional().orElse(null)
                ?: throw ValidationException("Transaction not found", code = "INVALID_TRANSACTION")
            if (tx.second != current.currency) throw BusinessRuleException("The transaction currency differs from the expense", "CURRENCY_MISMATCH")
            if (tx.first != -current.amountMinor) {
                throw BusinessRuleException("The transaction must be a debit of exactly the expense amount", "PAYMENT_AMOUNT_MISMATCH")
            }
        }
        try {
            transition(orgId, id, ExpenseAction.RECORD_PAYMENT,
                "paid_on = :paid, payment_reference = :ref, payment_transaction_id = :tx, payment_recorded_by = :actor, payment_recorded_at = now()",
                mapOf("paid" to payment.paidOn, "ref" to ref, "tx" to payment.transactionId, "actor" to access.userId))
        } catch (e: DuplicateKeyException) {
            throw ConflictException("This transaction already evidences another expense", "TRANSACTION_ALREADY_LINKED")
        }
        audit.record(AuditEntry("expense.payment_recorded", actorUserId = access.userId, organizationId = orgId, objectType = "expense", objectId = id.toString(),
            metadata = mapOf("paidOn" to payment.paidOn.toString(), "transactionId" to payment.transactionId?.toString())))
        return announce(orgId, "expense.paid", id)
    }

    @Transactional(readOnly = true)
    fun get(orgId: UUID, id: UUID): ExpenseView {
        guard.require(orgId, Permission.EXPENSE_READ)
        return load(orgId, id)
    }

    @Transactional(readOnly = true)
    fun list(orgId: UUID, f: ExpenseFilter, page: PageRequest): PageResponse<ExpenseView> {
        val access = guard.require(orgId, Permission.EXPENSE_READ)
        if (f.from != null && f.to != null && f.to.isBefore(f.from)) throw ValidationException("to must not be before from", code = "INVALID_PERIOD")
        val clauses = mutableListOf("e.organization_id = :org")
        val params = mutableMapOf<String, Any>("org" to orgId)
        f.status?.let { clauses += "e.status = :status"; params["status"] = it.name }
        f.supplierId?.let { clauses += "e.supplier_id = :sup"; params["sup"] = it }
        f.categoryId?.let { clauses += "e.category_id = :cat"; params["cat"] = it }
        f.from?.let { clauses += "e.expense_date >= :from"; params["from"] = it }
        f.to?.let { clauses += "e.expense_date <= :to"; params["to"] = it }
        if (f.mine) { clauses += "e.created_by = :me"; params["me"] = access.userId }
        val where = clauses.joinToString(" AND ")
        val total = jdbc.sql("SELECT count(*) FROM expense e WHERE $where").params(params).query(Long::class.java).single()
        val items = jdbc.sql("$SELECT WHERE $where ORDER BY e.expense_date DESC, e.created_at DESC, e.id LIMIT :limit OFFSET :offset")
            .params(params).param("limit", page.size).param("offset", page.offset).query { rs, _ -> map(rs) }.list()
        return PageResponse.of(items, page, total)
    }

    private fun requireNotAuthor(access: OrgAccess, current: ExpenseView, orgId: UUID, verb: String) {
        if (current.createdBy == access.userId) {
            // Independent transaction: the denial must be kept although this request rolls back.
            audit.recordIndependent(AuditEntry("expense.self_decision_denied", AuditOutcome.DENIED, actorUserId = access.userId, organizationId = orgId,
                objectType = "expense", objectId = current.id.toString(), metadata = mapOf("action" to verb)))
            throw ForbiddenException("You cannot $verb an expense you created", "FOUR_EYES_REQUIRED")
        }
    }

    /** Atomic compare-and-set on the status: concurrent transitions cannot both succeed. */
    private fun transition(orgId: UUID, id: UUID, action: ExpenseAction, extraSet: String, params: Map<String, Any?> = emptyMap()) {
        val set = buildString {
            append("status = :to, updated_at = now(), version = version + 1")
            if (extraSet.isNotBlank()) append(", ").append(extraSet)
        }
        var stmt = jdbc.sql("UPDATE expense SET $set WHERE id = :id AND organization_id = :org AND status IN (:from)")
            .param("to", action.to.name).param("id", id).param("org", orgId).param("from", action.from.map { it.name })
        params.forEach { (k, v) -> stmt = stmt.param(k, v) }
        if (stmt.update() == 0) {
            val status = jdbc.sql("SELECT status FROM expense WHERE id = :id AND organization_id = :org").param("id", id).param("org", orgId)
                .query(String::class.java).optional().orElseThrow { NotFoundException("Expense not found") }
            throw invalidState(ExpenseStatus.valueOf(status), action)
        }
    }

    private fun invalidState(status: ExpenseStatus, action: ExpenseAction) =
        ConflictException("Cannot ${action.name.lowercase().replace('_', ' ')} an expense in status $status", "INVALID_EXPENSE_STATE")

    private data class Valid(
        val description: String, val amountMinor: Long, val currency: String, val expenseDate: LocalDate, val dueDate: LocalDate?,
        val invoiceReference: String?, val supplierId: UUID?, val categoryId: UUID?,
    )

    private fun validate(orgId: UUID, i: ExpenseInput): Valid {
        val errors = mutableMapOf<String, String>()
        val description = i.description?.trim()
        if (description.isNullOrEmpty() || description.length > 500) errors["description"] = "must be 1-500 characters"
        if (i.amount == null) errors["amount"] = "is required"
        if (i.currency == null) errors["currency"] = "is required"
        if (i.expenseDate == null) errors["expenseDate"] = "is required"
        val inv = i.invoiceReference?.trim()?.takeIf { it.isNotEmpty() }
        if (inv != null && inv.length > 100) errors["invoiceReference"] = "must be at most 100 characters"
        if (errors.isNotEmpty()) throw ValidationException("The expense contains invalid fields", fieldErrors = errors)
        val currency = CurrencyCodes.requireValid(i.currency!!.uppercase())
        val money = Money.fromDecimal(i.amount!!, currency)
        if (money.amountMinor <= 0) throw ValidationException("amount must be positive", code = "INVALID_AMOUNT")
        val today = LocalDate.now(clock)
        val date = i.expenseDate!!
        if (date.isAfter(today.plusDays(1)) || date.isBefore(today.minusYears(10))) {
            throw ValidationException("expenseDate must be within the last 10 years and not in the future", code = "INVALID_DATE")
        }
        if (i.dueDate != null && i.dueDate.isBefore(date)) throw ValidationException("dueDate must not be before expenseDate", code = "INVALID_DATE")
        i.supplierId?.let { suppliers.requireActive(orgId, it) }
        i.categoryId?.let { requireExpenseCategory(jdbc, orgId, it) }
        return Valid(description!!, money.amountMinor, currency, date, i.dueDate, inv, i.supplierId, i.categoryId)
    }

    private fun load(orgId: UUID, id: UUID): ExpenseView =
        jdbc.sql("$SELECT WHERE e.id = :id AND e.organization_id = :org").param("id", id).param("org", orgId)
            .query { rs, _ -> map(rs) }.optional().orElseThrow { NotFoundException("Expense not found") }

    private fun map(rs: ResultSet) = ExpenseView(
        id = rs.getObject("id", UUID::class.java), status = ExpenseStatus.valueOf(rs.getString("status")), description = rs.getString("description"),
        amountMinor = rs.getLong("amount_minor"), currency = rs.getString("currency"), expenseDate = rs.getObject("expense_date", LocalDate::class.java),
        dueDate = rs.getObject("due_date", LocalDate::class.java), invoiceReference = rs.getString("invoice_reference"),
        supplierId = rs.getObject("supplier_id", UUID::class.java), supplierName = rs.getString("supplier_name"),
        categoryId = rs.getObject("category_id", UUID::class.java), categoryName = rs.getString("category_name"),
        createdBy = rs.getObject("created_by", UUID::class.java), createdAt = rs.getTimestamp("created_at").toInstant(),
        submittedAt = rs.getTimestamp("submitted_at")?.toInstant(), decidedBy = rs.getObject("decided_by", UUID::class.java),
        decidedAt = rs.getTimestamp("decided_at")?.toInstant(), decisionReason = rs.getString("decision_reason"),
        budgetOverride = rs.getBoolean("budget_override"), paidOn = rs.getObject("paid_on", LocalDate::class.java),
        paymentReference = rs.getString("payment_reference"), paymentTransactionId = rs.getObject("payment_transaction_id", UUID::class.java),
        paymentRecordedBy = rs.getObject("payment_recorded_by", UUID::class.java), version = rs.getLong("version"),
        receiptCount = rs.getInt("receipt_count"),
    )

    companion object {
        private val SELECT = """
            SELECT e.*, s.name AS supplier_name, c.name AS category_name,
                   (SELECT count(*) FROM expense_receipt r WHERE r.organization_id = e.organization_id AND r.expense_id = e.id) AS receipt_count
            FROM expense e
            LEFT JOIN supplier s ON s.id = e.supplier_id
            LEFT JOIN transaction_category c ON c.id = e.category_id
        """.trimIndent()
    }
}
