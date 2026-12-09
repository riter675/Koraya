package com.fincore.reconciliation

import com.fincore.imports.domain.CellKind
import com.fincore.imports.domain.ColumnMapping
import com.fincore.imports.domain.RawCell
import com.fincore.imports.domain.RecordNormalizer
import com.fincore.reconciliation.domain.Candidate
import com.fincore.reconciliation.domain.ExceptionType
import com.fincore.reconciliation.domain.MatchLevel
import com.fincore.reconciliation.domain.MatchingEngine
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.time.LocalDate
import java.util.UUID

class MatchingEngineTest {
    private val engine = MatchingEngine()
    private fun c(day: Int, amount: Long, ref: String? = null, desc: String = "x", currency: String = "XOF") =
        Candidate(UUID.randomUUID(), LocalDate.of(2026, 11, day), amount, currency, ref, desc)

    @Test
    fun `exact unique reference with equal amount is auto-confirmed`() {
        val s = c(2, 1000, "R1"); val b = c(1, 1000, "r1 ")
        val p = engine.match(listOf(s), listOf(b)).proposals.single()
        assertThat(p.level).isEqualTo(MatchLevel.EXACT)
        assertThat(p.autoConfirm).isTrue()
    }

    @Test
    fun `same reference but different currency is never matched`() {
        val r = engine.match(listOf(c(2, 1000, "R1")), listOf(c(2, 1000, "R1", currency = "EUR")))
        assertThat(r.proposals).isEmpty()
        assertThat(r.exceptions.map { it.type }).containsExactlyInAnyOrder(ExceptionType.MISSING_IN_BOOKS, ExceptionType.MISSING_IN_STATEMENT)
    }

    @Test
    fun `duplicated reference on one side is ambiguous, not auto-confirmed`() {
        val r = engine.match(listOf(c(2, 1000, "R1"), c(3, 1000, "R1")), listOf(c(2, 1000, "R1")))
        assertThat(r.proposals).noneMatch { it.autoConfirm }
        assertThat(r.exceptions.map { it.type }).contains(ExceptionType.MULTIPLE_CANDIDATES)
    }

    @Test
    fun `exact reference far apart in time is flagged as date mismatch`() {
        val r = engine.match(listOf(c(30, 1000, "R1")), listOf(Candidate(UUID.randomUUID(), LocalDate.of(2026, 9, 1), 1000, "XOF", "R1", "x")))
        assertThat(r.proposals.single().autoConfirm).isFalse()
        assertThat(r.exceptions.single().type).isEqualTo(ExceptionType.DATE_MISMATCH)
    }

    @Test
    fun `opposite signs never match approximately`() {
        val r = engine.match(listOf(c(2, 1000, desc = "loyer novembre")), listOf(c(2, -1000, desc = "loyer novembre")))
        assertThat(r.proposals).isEmpty()
    }

    @Test
    fun `approximate confidence is always below 80`() {
        val r = engine.match(listOf(c(5, 80000, desc = "Virement SOTRACO")), listOf(c(8, 79800, desc = "Virement SOTRACO transport")))
        val p = r.proposals.single()
        assertThat(p.level).isEqualTo(MatchLevel.APPROXIMATE)
        assertThat(p.confidence).isBetween(1, 79)
    }

    @Test
    fun `similarity ignores case and accents`() {
        assertThat(MatchingEngine.similarity("Payé à KOFI", "paye a kofi")).isEqualTo(1.0)
        assertThat(MatchingEngine.similarity("abc", "xyz")).isLessThan(0.1)
    }
}

class RecordNormalizerTest {
    private val n = RecordNormalizer(ColumnMapping(decimalSeparator = ","), "EUR", LocalDate.of(2026, 12, 9))

    @Test
    fun `parses common European and accounting formats`() {
        assertThat(n.parseDecimal(RawCell("1.234,56"))).isEqualByComparingTo(BigDecimal("1234.56"))
        assertThat(n.parseDecimal(RawCell("1 234,56"))).isEqualByComparingTo(BigDecimal("1234.56"))
        assertThat(n.parseDecimal(RawCell("(1 234,56)"))).isEqualByComparingTo(BigDecimal("-1234.56"))
        assertThat(n.parseDecimal(RawCell("1234,56-"))).isEqualByComparingTo(BigDecimal("-1234.56"))
        assertThat(n.parseDecimal(RawCell("1234.56", CellKind.NUMBER))).isEqualByComparingTo(BigDecimal("1234.56"))
    }

    @Test
    fun `rejects ambiguous or malformed amounts`() {
        listOf("1,2,3", "12.34", "1e5", "€12", "--5", "-(5)", "1.23.4").forEach { v ->
            assertThat(runCatching { n.parseDecimal(RawCell(v)) }.isFailure).describedAs(v).isTrue()
        }
    }
}
