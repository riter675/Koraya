package com.fincore.imports.domain

import com.fincore.shared.domain.ValidationException
import java.time.format.DateTimeFormatter

enum class FileFormat { CSV, XLSX }

enum class CellKind { TEXT, NUMBER, DATE }

/** A cell as read from the file. NUMBER/DATE come from typed spreadsheet cells (canonical text form). */
data class RawCell(val text: String?, val kind: CellKind = CellKind.TEXT)

data class RawRow(val rowNumber: Int, val cells: Map<String, RawCell>)

/** File-level rejection: nothing from the file can be trusted (missing columns, bad encoding...). */
class FileRejectedException(val code: String, message: String) : RuntimeException(message)

/**
 * How source columns map to the normalized model. Exactly one amount strategy:
 * a signed [amount] column, or [debit]/[credit] columns (debit becomes negative).
 */
data class ColumnMapping(
    val bookingDate: String = "date",
    val valueDate: String? = null,
    val amount: String? = "amount",
    val debit: String? = null,
    val credit: String? = null,
    val currency: String? = null,
    val description: String = "description",
    val reference: String? = null,
    val type: String? = null,
    val dateFormat: String = "yyyy-MM-dd",
    val decimalSeparator: String = ".",
    /** null = auto-detect among , ; TAB | */
    val delimiter: String? = null,
    /** UTF-8 (strict) or WINDOWS-1252 for legacy bank exports. */
    val encoding: String = "UTF-8",
) {
    fun validate() {
        val errors = linkedMapOf<String, String>()
        val hasAmount = !amount.isNullOrBlank()
        val hasDebitCredit = !debit.isNullOrBlank() || !credit.isNullOrBlank()
        if (hasAmount == hasDebitCredit) errors["amount"] = "map either 'amount' or 'debit'/'credit', not both"
        if (bookingDate.isBlank()) errors["bookingDate"] = "required"
        if (description.isBlank()) errors["description"] = "required"
        if (decimalSeparator !in setOf(".", ",")) errors["decimalSeparator"] = "must be '.' or ','"
        if (delimiter != null && delimiter !in setOf(",", ";", "\t", "|")) errors["delimiter"] = "must be one of , ; TAB |"
        if (encoding.uppercase() !in setOf("UTF-8", "WINDOWS-1252")) errors["encoding"] = "must be UTF-8 or WINDOWS-1252"
        if (!Regex("^[dMyu/.\\- ]{6,12}$").matches(dateFormat) || runCatching { DateTimeFormatter.ofPattern(dateFormat) }.isFailure) {
            errors["dateFormat"] = "unsupported date pattern"
        }
        val cols = listOfNotNull(bookingDate, valueDate, amount, debit, credit, currency, description, reference, type).filter { it.isNotBlank() }
        if (cols.any { it.length > 100 }) errors["columns"] = "column names are limited to 100 characters"
        if (errors.isNotEmpty()) throw ValidationException("Invalid column mapping", code = "INVALID_MAPPING", fieldErrors = errors)
    }

    fun requiredColumns(): List<String> =
        listOfNotNull(bookingDate, valueDate, amount, debit, credit, currency, description, reference, type).filter { it.isNotBlank() }
}
