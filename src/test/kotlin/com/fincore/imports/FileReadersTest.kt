package com.fincore.imports

import com.fincore.imports.domain.ColumnMapping
import com.fincore.imports.domain.FileRejectedException
import com.fincore.imports.infrastructure.CsvTableReader
import com.fincore.imports.infrastructure.FileInspector
import com.fincore.imports.infrastructure.XlsxTableReader
import com.fincore.shared.domain.ValidationException
import org.apache.poi.xssf.usermodel.XSSFWorkbook
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.util.zip.ZipEntry
import java.util.zip.ZipInputStream
import java.util.zip.ZipOutputStream

/** Hostile and badly encoded files are refused before any row is read. */
class FileReadersTest {
    private val header = "date,amount,description\n"

    private fun csv(bytes: ByteArray, encoding: String = "UTF-8"): List<String> {
        var headers = emptyList<String>()
        val rows = CsvTableReader.read(bytes, ColumnMapping(encoding = encoding), 100) { headers = it }.toList()
        return headers + rows.map { it.cells.getValue("description").text.orEmpty() }
    }

    @Test
    fun `text that is not valid in the declared encoding is refused, not guessed`() {
        val latin1 = (header + "2026-01-05,100,Caf\u00e9\n").toByteArray(Charsets.ISO_8859_1)
        assertThat(assertThrows<FileRejectedException> { csv(latin1) }.code).isEqualTo("INVALID_ENCODING")
        assertThat(csv(latin1, "WINDOWS-1252")).contains("Café")
        // A UTF-8 byte-order mark is not part of the first column name.
        assertThat(csv(byteArrayOf(0xEF.toByte(), 0xBB.toByte(), 0xBF.toByte()) + (header + "2026-01-05,1,x\n").toByteArray())).startsWith("date")
    }

    @Test
    fun `UTF-16 and binary content are not accepted as CSV`() {
        val utf16 = byteArrayOf(0xFF.toByte(), 0xFE.toByte()) + header.toByteArray(Charsets.UTF_16LE)
        assertThat(assertThrows<ValidationException> { FileInspector.detect("releve.csv", utf16) }.code).isEqualTo("FILE_TYPE_MISMATCH")
        val gzip = byteArrayOf(0x1F, 0x8B.toByte(), 8, 0) + ByteArray(20)
        assertThat(assertThrows<ValidationException> { FileInspector.detect("releve.csv", gzip) }.code).isEqualTo("FILE_TYPE_MISMATCH")
    }

    @Test
    fun `file names cannot traverse paths or inject control characters`() {
        assertThat(FileInspector.sanitizeFileName("../../etc/passwd")).isEqualTo("passwd")
        assertThat(FileInspector.sanitizeFileName("C:\\x\\..\\releve\r\nX-Evil: 1.csv")).doesNotContain("\r", "\n", "\\", "/")
        assertThat(FileInspector.sanitizeFileName("..")).isEqualTo("upload")
    }

    private fun workbook(): ByteArray = ByteArrayOutputStream().also { out ->
        XSSFWorkbook().use { wb ->
            val sheet = wb.createSheet("s")
            sheet.createRow(0).apply { createCell(0).setCellValue("date"); createCell(1).setCellValue("amount"); createCell(2).setCellValue("description") }
            sheet.createRow(1).apply { createCell(0).setCellValue("2026-01-05"); createCell(1).setCellValue(1250.0); createCell(2).setCellValue("ok") }
            wb.write(out)
        }
    }.toByteArray()

    /** Copies [xlsx], appending [size] spaces (valid trailing XML whitespace) to the sheet part: compresses about 1000:1. */
    private fun withPadding(xlsx: ByteArray, size: Int): ByteArray = ByteArrayOutputStream().also { out ->
        ZipOutputStream(out).use { zout ->
            ZipInputStream(ByteArrayInputStream(xlsx)).use { zin ->
                generateSequence { zin.nextEntry }.forEach { e ->
                    zout.putNextEntry(ZipEntry(e.name))
                    zin.copyTo(zout)
                    if (e.name == "xl/worksheets/sheet1.xml") {
                        val chunk = ByteArray(minOf(size, 1 shl 20)) { ' '.code.toByte() }
                        var left = size
                        while (left > 0) { val n = minOf(left, chunk.size); zout.write(chunk, 0, n); left -= n }
                    }
                    zout.closeEntry()
                }
            }
        }
    }.toByteArray()

    @Test
    fun `an XLSX zip bomb is refused while the same workbook without it is read`() {
        val plain = workbook()
        val rows = XlsxTableReader.read(plain, ColumnMapping(), 100) {}.toList()
        assertThat(rows).hasSize(1)
        // Control: the same padding, small enough to stay within POI's grace size, is read normally; so the refusal
        // below comes from the inflation-ratio limit, not from the padding itself.
        assertThat(XlsxTableReader.read(withPadding(plain, 4 * 1024), ColumnMapping(), 100) {}.toList()).hasSize(1)

        val bomb = withPadding(plain, 64 shl 20)
        assertThat(bomb.size).`as`("compressed size stays under the upload limit").isLessThan(1 shl 20)
        assertThat(FileInspector.detect("bomb.xlsx", bomb).name).isEqualTo("XLSX")
        assertThat(assertThrows<FileRejectedException> { XlsxTableReader.read(bomb, ColumnMapping(), 100) {}.toList() }.code).isEqualTo("CORRUPTED_FILE")
    }
}
