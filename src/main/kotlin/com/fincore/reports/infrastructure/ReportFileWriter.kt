package com.fincore.reports.infrastructure

import com.fincore.reports.domain.ExportFormat
import com.fincore.reports.domain.ReportTable
import org.apache.poi.ss.usermodel.CellType
import org.apache.poi.ss.usermodel.Workbook
import org.apache.poi.xssf.usermodel.XSSFWorkbook
import java.io.OutputStream
import java.io.OutputStreamWriter
import java.math.BigDecimal
import java.time.LocalDate

/**
 * Writes a [ReportTable] as CSV or XLSX. Text that a spreadsheet would read as a formula is neutralised
 * in CSV (CWE-1236); in XLSX every text cell is written as a string cell, never as a formula.
 */
object ReportFileWriter {

    fun write(table: ReportTable, format: ExportFormat, out: OutputStream) = when (format) {
        ExportFormat.CSV -> csv(table, out)
        ExportFormat.XLSX -> xlsx(table, out)
    }

    private fun csv(table: ReportTable, out: OutputStream) {
        val w = OutputStreamWriter(out, Charsets.UTF_8)
        w.write(table.columns.joinToString(",") + "\n")
        for (row in table.rows) w.write(row.joinToString(",") { csvCell(it) } + "\n")
        w.flush()
    }

    internal fun csvCell(v: Any?): String = when (v) {
        null -> ""
        is BigDecimal -> v.toPlainString()
        is Number, is Boolean, is LocalDate -> v.toString()
        else -> {
            val s = v.toString()
            val safe = if (s.isNotEmpty() && s[0] in "=+-@\t\r") "'$s" else s
            "\"" + safe.replace("\"", "\"\"") + "\""
        }
    }

    /** The double equal to [n], or null when no double represents it exactly (beyond 2^53 or 15+ significant digits). */
    internal fun exactDouble(n: Number): Double? {
        val exact = when (n) { is BigDecimal -> n; is Long -> BigDecimal.valueOf(n); else -> BigDecimal(n.toString()) }
        val d = exact.toDouble()
        if (!d.isFinite()) return null
        // Exact binary value of d, and the shortest decimal Excel will display: both must equal the source figure.
        return d.takeIf { BigDecimal(d).compareTo(exact) == 0 || (BigDecimal(d.toString()).compareTo(exact) == 0 && exact.precision() <= 15) }
    }

    private fun plain(n: Any): String = if (n is BigDecimal) n.toPlainString() else n.toString()

    private fun xlsx(table: ReportTable, out: OutputStream) {
        XSSFWorkbook().use { wb ->
            val sheet = wb.createSheet("Report")
            val bold = wb.createCellStyle().apply { setFont(wb.createFont().apply { bold = true }) }
            val dateStyle = wb.createCellStyle().apply { dataFormat = wb.createDataFormat().getFormat("yyyy-mm-dd") }
            val header = sheet.createRow(0)
            table.columns.forEachIndexed { i, c -> header.createCell(i).apply { setCellValue(c); cellStyle = bold } }
            table.rows.forEachIndexed { r, row ->
                val line = sheet.createRow(r + 1)
                row.forEachIndexed { i, v ->
                    val cell = line.createCell(i)
                    when (v) {
                        null -> cell.setBlank()
                        // Spreadsheet numbers are IEEE doubles. A figure is written as a number only when the double
                        // holds it exactly; otherwise as text with every digit (never silently rounded).
                        is Long, is Int, is BigDecimal -> when (val d = exactDouble(v as Number)) {
                            null -> cell.setCellValue(plain(v))
                            else -> cell.setCellValue(d)
                        }
                        is Boolean -> cell.setCellValue(v)
                        is LocalDate -> { cell.setCellValue(v); cell.cellStyle = dateStyle }
                        else -> cell.setCellValue(v.toString())
                    }
                }
            }
            sheet.createFreezePane(0, 1)
            table.columns.indices.forEach { sheet.setColumnWidth(it, 18 * 256) }
            aboutSheet(wb, table)
            wb.write(out)
        }
        out.flush()
    }

    private fun aboutSheet(wb: Workbook, table: ReportTable) {
        val about = wb.createSheet("About")
        table.about.forEachIndexed { i, (k, v) ->
            val row = about.createRow(i)
            row.createCell(0, CellType.STRING).setCellValue(k)
            row.createCell(1, CellType.STRING).setCellValue(v)
        }
        about.setColumnWidth(0, 16 * 256)
        about.setColumnWidth(1, 110 * 256)
    }
}
