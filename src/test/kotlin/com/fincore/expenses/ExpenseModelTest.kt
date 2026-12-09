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
}
