package com.fincore.reports

import com.fincore.reports.domain.Granularity
import com.fincore.reports.domain.RawCategoryRow
import com.fincore.reports.domain.ReportPeriod
import com.fincore.reports.domain.breakdown
import com.fincore.reports.domain.share
import com.fincore.reports.infrastructure.ReportFileWriter
import com.fincore.shared.domain.BusinessRuleException
import com.fincore.shared.domain.ValidationException
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import java.math.BigDecimal
import java.time.LocalDate
import java.util.UUID

class ReportModelTest {

    @Test
    fun `period validation is inclusive and bounded per granularity`() {
        assertThat(ReportPeriod.of(LocalDate.of(2026, 1, 1), LocalDate.of(2026, 1, 1)).days).isEqualTo(1)
        assertThat(ReportPeriod.of(LocalDate.of(2024, 1, 1), LocalDate.of(2024, 12, 31), Granularity.DAY.maxSpanDays).days).isEqualTo(366)
        assertThat(assertThrows<ValidationException> { ReportPeriod.of(LocalDate.of(2024, 1, 1), LocalDate.of(2025, 1, 1), Granularity.DAY.maxSpanDays) }.code)
            .isEqualTo("PERIOD_TOO_LARGE")
        assertThat(assertThrows<ValidationException> { ReportPeriod.of(null, LocalDate.of(2025, 1, 1)) }.code).isEqualTo("INVALID_PERIOD")
        assertThat(assertThrows<ValidationException> { ReportPeriod.of(LocalDate.of(2025, 1, 2), LocalDate.of(2025, 1, 1)) }.code).isEqualTo("INVALID_PERIOD")
    }

    @Test
    fun `shares round half-up in basis points and series are grouped per currency`() {
        assertThat(share(1, 3)).isEqualTo(3333)
        assertThat(share(2, 3)).isEqualTo(6667)
        assertThat(share(5, 0)).isZero()
        val cat = UUID.randomUUID()
        val series = breakdown(listOf(
            RawCategoryRow("XOF", cat, "Loyer", 1, 100_000), RawCategoryRow("EUR", null, null, 2, 99), RawCategoryRow("XOF", null, null, 3, 50_000),
        ))
        assertThat(series.map { it.currency }).containsExactly("EUR", "XOF")
        val xof = series.last()
        assertThat(xof.totalMinor).isEqualTo(150_000)
        assertThat(xof.count).isEqualTo(4)
        assertThat(xof.categories.map { it.shareBasisPoints }).containsExactly(6667, 3333)
        assertThat(xof.categories.last().uncategorized).isTrue()
    }

    @Test
    fun `aggregates that leave the 64-bit range fail instead of wrapping`() {
        val e = assertThrows<BusinessRuleException> { breakdown(listOf(RawCategoryRow("XOF", null, null, 1, Long.MAX_VALUE), RawCategoryRow("XOF", UUID.randomUUID(), "x", 1, 1))) }
        assertThat(e.code).isEqualTo("AGGREGATE_OVERFLOW")
    }

    @Test
    fun `CSV cells neutralise formulas and keep numbers plain`() {
        assertThat(ReportFileWriter.csvCell("=1+1")).isEqualTo("\"'=1+1\"")
        assertThat(ReportFileWriter.csvCell("-5 frais")).isEqualTo("\"'-5 frais\"")
        assertThat(ReportFileWriter.csvCell("a\"b")).isEqualTo("\"a\"\"b\"")
        assertThat(ReportFileWriter.csvCell(-126_500L)).isEqualTo("-126500")
        assertThat(ReportFileWriter.csvCell(BigDecimal("1E+3"))).isEqualTo("1000")
        assertThat(ReportFileWriter.csvCell(null)).isEmpty()
    }
}
