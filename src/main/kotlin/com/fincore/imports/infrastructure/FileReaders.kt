package com.fincore.imports.infrastructure

import com.fincore.imports.domain.CellKind
import com.fincore.imports.domain.ColumnMapping
import com.fincore.imports.domain.FileFormat
import com.fincore.imports.domain.FileRejectedException
import com.fincore.imports.domain.RawCell
import com.fincore.imports.domain.RawRow
import com.fincore.shared.domain.ValidationException
import org.apache.commons.csv.CSVFormat
import org.apache.commons.csv.CSVParser
import org.apache.poi.openxml4j.util.ZipSecureFile
import org.apache.poi.ss.usermodel.CellType
import org.apache.poi.ss.usermodel.DataFormatter
import org.apache.poi.ss.usermodel.DateUtil
import org.apache.poi.ss.util.NumberToTextConverter
import org.apache.poi.xssf.usermodel.XSSFWorkbook
import java.io.ByteArrayInputStream
import java.io.StringReader
import java.nio.ByteBuffer
import java.nio.charset.CharacterCodingException
import java.nio.charset.Charset
import java.nio.charset.CodingErrorAction

/**
 * Identifies the REAL file type from its content (magic bytes), never trusting the client's
 * declared content type, and checks it against the file extension.
 */
object FileInspector {
    private val ZIP = byteArrayOf(0x50, 0x4B, 0x03, 0x04)
    private val OLE = byteArrayOf(0xD0.toByte(), 0xCF.toByte(), 0x11, 0xE0.toByte())

    fun detect(fileName: String, bytes: ByteArray): FileFormat {
        if (bytes.isEmpty()) throw ValidationException("The file is empty", code = "EMPTY_FILE")
        val ext = fileName.substringAfterLast('.', "").lowercase()
        val head = bytes.copyOfRange(0, minOf(8192, bytes.size))
        return when {
            startsWith(bytes, ZIP) -> if (ext == "xlsx") FileFormat.XLSX else
                throw ValidationException("File content (ZIP/XLSX) does not match its extension", code = "FILE_TYPE_MISMATCH")
            startsWith(bytes, OLE) -> throw ValidationException("Legacy .xls files are not supported; save as .xlsx or .csv", code = "UNSUPPORTED_FORMAT")
            ext == "xlsx" -> throw ValidationException("The file is not a valid XLSX document", code = "FILE_TYPE_MISMATCH")
            ext !in setOf("csv", "txt") -> throw ValidationException("Only .csv and .xlsx files are accepted", code = "UNSUPPORTED_FORMAT")
            looksBinary(head) -> throw ValidationException("The file is not a text CSV file", code = "FILE_TYPE_MISMATCH")
            else -> FileFormat.CSV
        }
    }

    private fun startsWith(b: ByteArray, prefix: ByteArray) = b.size >= prefix.size && prefix.indices.all { b[it] == prefix[it] }

    private fun looksBinary(head: ByteArray): Boolean {
        if (head.any { it == 0.toByte() }) return true
        val s = String(head, Charsets.ISO_8859_1)
        return s.startsWith("%PDF") || s.startsWith("MZ") || s.startsWith("\u007FELF") || s.startsWith("\u001F\u008B")
    }

    /** Basename only, no path separators or control characters (path traversal / header injection safe). */
    fun sanitizeFileName(name: String?): String {
        val base = (name ?: "upload").replace('\\', '/').substringAfterLast('/')
        val cleaned = base.replace(Regex("[^A-Za-z0-9._ -]"), "_").trim().trimStart('.')
        return cleaned.ifEmpty { "upload" }.take(255)
    }
}

interface TableReader {
    /** Header names in file order, and rows as a lazily consumed sequence. */
    fun read(bytes: ByteArray, mapping: ColumnMapping, maxRows: Int, onHeader: (List<String>) -> Unit): Sequence<RawRow>
}

object CsvTableReader : TableReader {
    override fun read(bytes: ByteArray, mapping: ColumnMapping, maxRows: Int, onHeader: (List<String>) -> Unit): Sequence<RawRow> {
        val text = decode(bytes, mapping.encoding).removePrefix("﻿")
        val firstLine = text.lineSequence().firstOrNull { it.isNotBlank() } ?: throw FileRejectedException("EMPTY_FILE", "Le fichier n'a pas de ligne d'en-tête")
        val delimiter = mapping.delimiter?.first() ?: listOf(',', ';', '\t', '|').maxBy { d -> firstLine.count { it == d } }
        val format = CSVFormat.DEFAULT.builder()
            .setDelimiter(delimiter).setHeader().setSkipHeaderRecord(true)
            .setIgnoreEmptyLines(true).setTrim(true).setAllowMissingColumnNames(false).setDuplicateHeaderMode(org.apache.commons.csv.DuplicateHeaderMode.DISALLOW)
            .get()
        val parser = try {
            CSVParser.parse(StringReader(text), format)
        } catch (e: Exception) {
            throw FileRejectedException("INVALID_HEADER", "Ligne d'en-tête invalide (nom de colonne vide ou en double)")
        }
        onHeader(parser.headerNames)
        return sequence {
            parser.use {
                var count = 0
                val iterator = parser.iterator()
                while (true) {
                    val record = try {
                        if (!iterator.hasNext()) break
                        iterator.next()
                    } catch (e: Exception) {
                        throw FileRejectedException("MALFORMED_CSV", "Structure CSV invalide vers la ligne ${parser.currentLineNumber}")
                    }
                    if (++count > maxRows) throw FileRejectedException("TOO_MANY_ROWS", "Le fichier dépasse le maximum de $maxRows lignes")
                    val cells = parser.headerNames.associateWith { h -> RawCell(if (record.isSet(h)) record.get(h) else null) }
                    // Header is line 1: data row numbers are reported as spreadsheet-like line numbers.
                    yield(RawRow((record.recordNumber + 1).toInt(), cells))
                }
            }
        }
    }

    private fun decode(bytes: ByteArray, encoding: String): String {
        val charset = if (encoding.uppercase() == "WINDOWS-1252") Charset.forName("windows-1252") else Charsets.UTF_8
        return try {
            charset.newDecoder().onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT)
                .decode(ByteBuffer.wrap(bytes)).toString()
        } catch (e: CharacterCodingException) {
            throw FileRejectedException("INVALID_ENCODING", "Le fichier n'est pas un texte $encoding valide : choisissez un autre encodage")
        }
    }
}

object XlsxTableReader : TableReader {
    init {
        // Zip-bomb protections (POI defaults made explicit).
        ZipSecureFile.setMinInflateRatio(0.01)
        ZipSecureFile.setMaxEntrySize(200L * 1024 * 1024)
    }

    override fun read(bytes: ByteArray, mapping: ColumnMapping, maxRows: Int, onHeader: (List<String>) -> Unit): Sequence<RawRow> {
        val wb = try {
            XSSFWorkbook(ByteArrayInputStream(bytes))
        } catch (e: Exception) {
            throw FileRejectedException("CORRUPTED_FILE", "Le fichier XLSX est illisible")
        }
        val sheet = wb.getSheetAt(0) ?: throw FileRejectedException("EMPTY_FILE", "Le classeur ne contient aucune feuille")
        val fmt = DataFormatter()
        val headerRow = sheet.getRow(sheet.firstRowNum) ?: throw FileRejectedException("EMPTY_FILE", "La feuille n'a pas de ligne d'en-tête")
        val headers = (0 until headerRow.lastCellNum).map { fmt.formatCellValue(headerRow.getCell(it)).trim() }
        if (headers.any { it.isEmpty() } || headers.toSet().size != headers.size) {
            throw FileRejectedException("INVALID_HEADER", "Ligne d'en-tête invalide (nom de colonne vide ou en double)")
        }
        onHeader(headers)
        return sequence {
            wb.use {
                var count = 0
                for (r in (sheet.firstRowNum + 1)..sheet.lastRowNum) {
                    val row = sheet.getRow(r) ?: continue
                    val cells = headers.mapIndexed { i, h -> h to toCell(row.getCell(i), fmt) }.toMap()
                    if (cells.values.all { it.text.isNullOrBlank() }) continue
                    if (++count > maxRows) throw FileRejectedException("TOO_MANY_ROWS", "Le fichier dépasse le maximum de $maxRows lignes")
                    yield(RawRow(r + 1, cells))
                }
            }
        }
    }

    /**
     * XLSX stores numbers as IEEE doubles. They are converted with Excel's own 15-significant-digit
     * text rule (NumberToTextConverter), never with Double.toString, then parsed as BigDecimal;
     * excess precision is rejected downstream instead of being rounded.
     */
    private fun toCell(cell: org.apache.poi.ss.usermodel.Cell?, fmt: DataFormatter): RawCell {
        if (cell == null) return RawCell(null)
        val type = if (cell.cellType == CellType.FORMULA) cell.cachedFormulaResultType else cell.cellType
        return when (type) {
            CellType.NUMERIC ->
                if (DateUtil.isCellDateFormatted(cell)) RawCell(cell.localDateTimeCellValue.toLocalDate().toString(), CellKind.DATE)
                else RawCell(NumberToTextConverter.toText(cell.numericCellValue), CellKind.NUMBER)
            CellType.STRING -> RawCell(cell.stringCellValue)
            CellType.BOOLEAN -> RawCell(cell.booleanCellValue.toString())
            CellType.BLANK -> RawCell(null)
            else -> RawCell(fmt.formatCellValue(cell))
        }
    }
}
