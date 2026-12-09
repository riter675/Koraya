package com.fincore.expenses.domain

import java.math.BigDecimal
import java.math.RoundingMode

/**
 * Expense lifecycle. PAID only records that a payment was made outside the platform.
 *
 * DRAFT ──submit──▶ SUBMITTED ──approve──▶ APPROVED ──record payment──▶ PAID
 *   │                  │  └──reject──▶ REJECTED
 *   └──cancel──▶ CANCELLED ◀──cancel──┘
 */
enum class ExpenseStatus {
    DRAFT, SUBMITTED, APPROVED, REJECTED, PAID, CANCELLED;

    val editable: Boolean get() = this == DRAFT
    val terminal: Boolean get() = this in setOf(REJECTED, PAID, CANCELLED)
}

enum class ExpenseAction(val from: Set<ExpenseStatus>, val to: ExpenseStatus) {
    SUBMIT(setOf(ExpenseStatus.DRAFT), ExpenseStatus.SUBMITTED),
    APPROVE(setOf(ExpenseStatus.SUBMITTED), ExpenseStatus.APPROVED),
    REJECT(setOf(ExpenseStatus.SUBMITTED), ExpenseStatus.REJECTED),
    CANCEL(setOf(ExpenseStatus.DRAFT, ExpenseStatus.SUBMITTED), ExpenseStatus.CANCELLED),
    RECORD_PAYMENT(setOf(ExpenseStatus.APPROVED), ExpenseStatus.PAID),
    ;

    fun allowedFrom(status: ExpenseStatus) = status in from
}

enum class BudgetHealth { OK, WARNING, EXCEEDED }

/**
 * Budget consumption. [consumedMinor] = approved + paid expenses; [committedMinor] = submitted
 * (awaiting decision). Utilisation is expressed in basis points to stay in integer arithmetic.
 */
data class BudgetUsage(val budgetMinor: Long, val consumedMinor: BigDecimal, val committedMinor: BigDecimal, val warningThresholdPct: Int) {
    init {
        require(budgetMinor > 0) { "budget must be positive" }
        require(warningThresholdPct in 1..100) { "threshold must be 1..100" }
    }

    val remainingMinor: BigDecimal get() = BigDecimal.valueOf(budgetMinor) - consumedMinor

    /** Consumed / budget in basis points (10000 = 100 %), rounded down. */
    val utilisationBasisPoints: Long
        get() = consumedMinor.multiply(BigDecimal.valueOf(10_000)).divide(BigDecimal.valueOf(budgetMinor), 0, RoundingMode.DOWN).toLong()

    val health: BudgetHealth
        get() = when {
            consumedMinor > BigDecimal.valueOf(budgetMinor) -> BudgetHealth.EXCEEDED
            utilisationBasisPoints >= warningThresholdPct * 100L -> BudgetHealth.WARNING
            else -> BudgetHealth.OK
        }

    /** True if approving [amountMinor] more would take consumption above the budget. */
    fun wouldExceed(amountMinor: Long): Boolean = consumedMinor + BigDecimal.valueOf(amountMinor) > BigDecimal.valueOf(budgetMinor)
}
