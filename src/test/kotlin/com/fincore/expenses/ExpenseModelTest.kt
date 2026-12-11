package com.fincore.expenses

import com.fincore.expenses.domain.BudgetHealth
import com.fincore.expenses.domain.BudgetUsage
import com.fincore.expenses.domain.ExpenseAction
import com.fincore.expenses.domain.ExpenseStatus
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.math.BigDecimal

class ExpenseModelTest {
    @Test
    fun `transitions follow the lifecycle and terminal states allow nothing`() {
        assertThat(ExpenseAction.SUBMIT.allowedFrom(ExpenseStatus.DRAFT)).isTrue()
        assertThat(ExpenseAction.APPROVE.allowedFrom(ExpenseStatus.DRAFT)).isFalse()
        assertThat(ExpenseAction.RECORD_PAYMENT.allowedFrom(ExpenseStatus.SUBMITTED)).isFalse()
        ExpenseStatus.entries.filter { it.terminal }.forEach { s ->
            assertThat(ExpenseAction.entries.none { it.allowedFrom(s) }).`as`("terminal $s").isTrue()
        }
    }

    @Test
    fun `budget health uses integer basis points and the warning threshold`() {
        fun usage(consumed: Long) = BudgetUsage(100_000, BigDecimal.valueOf(consumed), BigDecimal.ZERO, 80)
        assertThat(usage(79_999).health).isEqualTo(BudgetHealth.OK)
        assertThat(usage(79_999).utilisationBasisPoints).isEqualTo(7999)
        assertThat(usage(80_000).health).isEqualTo(BudgetHealth.WARNING)
        assertThat(usage(100_000).health).isEqualTo(BudgetHealth.WARNING)
        assertThat(usage(100_001).health).isEqualTo(BudgetHealth.EXCEEDED)
        assertThat(usage(100_000).wouldExceed(1)).isTrue()
        assertThat(usage(99_999).wouldExceed(1)).isFalse()
        // Sums beyond Long range do not overflow.
        val huge = BudgetUsage(Long.MAX_VALUE, BigDecimal.valueOf(Long.MAX_VALUE), BigDecimal.ZERO, 80)
        assertThat(huge.wouldExceed(Long.MAX_VALUE)).isTrue()
    }

    @Test
    fun `submitted expenses count towards the alert and can overcommit a budget`() {
        fun usage(consumed: Long, committed: Long) = BudgetUsage(100_000, BigDecimal.valueOf(consumed), BigDecimal.valueOf(committed), 80)
        // The case found on 2026-12-11: nothing approved yet, 120 000 submitted against 100 000.
        assertThat(usage(0, 120_000).health).isEqualTo(BudgetHealth.OVERCOMMITTED)
        assertThat(usage(0, 120_000).availableMinor).isEqualByComparingTo("-20000")
        assertThat(usage(0, 120_000).remainingMinor).isEqualByComparingTo("100000")
        assertThat(usage(50_000, 30_000).health).isEqualTo(BudgetHealth.WARNING)   // 80 % once approved
        assertThat(usage(50_000, 29_999).health).isEqualTo(BudgetHealth.OK)
        assertThat(usage(60_000, 40_000).health).isEqualTo(BudgetHealth.WARNING)   // exactly at the ceiling
        assertThat(usage(60_000, 40_001).health).isEqualTo(BudgetHealth.OVERCOMMITTED)
        assertThat(usage(100_001, 0).health).isEqualTo(BudgetHealth.EXCEEDED)      // consumed above wins
    }
}
