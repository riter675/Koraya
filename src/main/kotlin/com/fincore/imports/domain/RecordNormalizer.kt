package com.fincore.imports.domain

import com.fincore.shared.domain.CurrencyCodes
import com.fincore.shared.domain.Money
import com.fincore.shared.domain.ValidationException
import java.math.BigDecimal
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.format.DateTimeParseException
import java.time.format.ResolverStyle

data class NormalizedRecord(
    val rowNumber: Int,
    val bookingDate: LocalDate,
    val valueDate: LocalDate?,
    val amountMinor: Long,
    val currency: String,
    val description: String,
    val externalRef: String?,
    val type: String?,
    val original: Map<String, String?>,
)

data class RowError(val rowNumber: Int, val code: String, val message: String, val original: Map<String, String?>)

sealed interface RowResult {
    data class Ok(val record: NormalizedRecord) : RowResult
    data class Error(val error: RowError) : RowResult
}

/**
 * Pure normalization of one raw row (IMP-002). Row messages are French: they are the import report shown to the
 * person who uploaded the file (screens branch on the stable `code`, the message adds the offending value). No floating point anywhere: amounts are parsed
 * as decimal text into BigDecimal then converted to integer minor units, rejecting excess precision.
 */
class RecordNormalizer(
    private val mapping: ColumnMapping,
    private val accountCurrency: String,
    private val today: LocalDate,
) {
    private val dateFormatter: DateTimeFormatter =
        // 'y' (year-of-era) requires an era under STRICT resolution; 'u' (proleptic year) does not.
        DateTimeFormatter.ofPattern(mapping.dateFormat.replace('y', 'u')).withResolverStyle(ResolverStyle.STRICT)
    private val minDate = LocalDate.of(1970, 1, 1)
    private val maxDate = today.plusDays(31)

    fun normalize(row: RawRow): RowResult {
        val original = row.cells.mapValues { it.value.text }
        fun err(code: String, message: String) = RowResult.Error(RowError(row.rowNumber, code, message, original))
        try {
            val booking = parseDate(row.cells[mapping.bookingDate], "Date d'opération") ?: return err("MISSING_DATE", "Date d'opération vide")
            val value = mapping.valueDate?.let { parseDate(row.cells[it], "Date de valeur") }
            val decimal = parseAmountValue(row) ?: return err("MISSING_AMOUNT", "Montant vide")
            val currency = mapping.currency?.let { row.cells[it]?.text?.trim()?.uppercase()?.takeIf { c -> c.isNotEmpty() } } ?: accountCurrency
            if (!CurrencyCodes.isValid(currency)) return err("INVALID_CURRENCY", "Devise « ${currency.take(10)} » inconnue (code ISO 4217 attendu)")
            if (currency != accountCurrency) return err("CURRENCY_MISMATCH", "Devise $currency différente de celle du compte ($accountCurrency)")
            val money = Money.fromDecimal(decimal, currency)
            if (money.amountMinor == 0L) return err("ZERO_AMOUNT", "Montant nul")
            val description = clean(row.cells[mapping.description]?.text)
            if (description.isNullOrEmpty()) return err("MISSING_DESCRIPTION", "Libellé vide")
            val ref = mapping.reference?.let { clean(row.cells[it]?.text) }?.takeIf { it.isNotEmpty() }
            if (ref != null && ref.length > 140) return err("INVALID_REFERENCE", "Référence de plus de 140 caractères")
            val type = mapping.type?.let { clean(row.cells[it]?.text) }?.takeIf { it.isNotEmpty() }?.take(60)
            return RowResult.Ok(NormalizedRecord(row.rowNumber, booking, value, money.amountMinor, currency, description.take(500), ref, type, original))
        } catch (e: RowValueException) {
            return err(e.code, e.message!!)
        } catch (e: ValidationException) {
            return if (e.code == "INVALID_AMOUNT_PRECISION") err(e.code, "Trop de décimales pour la devise $accountCurrency")
            else err(if (e.code == "VALIDATION_ERROR") "INVALID_AMOUNT" else e.code, "Montant invalide")
        }
    }

    private class RowValueException(val code: String, message: String) : RuntimeException(message)

    private fun parseDate(cell: RawCell?, label: String): LocalDate? {
        val text = cell?.text?.trim()?.takeIf { it.isNotEmpty() } ?: return null
        val date = try {
            if (cell.kind == CellKind.DATE) LocalDate.parse(text) else LocalDate.parse(text, dateFormatter)
        } catch (e: DateTimeParseException) {
            throw RowValueException("INVALID_DATE", "$label invalide : « ${text.take(30)} » (format attendu ${mapping.dateFormat})")
        }
        if (date.isBefore(minDate) || date.isAfter(maxDate)) throw RowValueException("DATE_OUT_OF_RANGE", "$label hors de la période acceptée : $date")
        return date
    }

    private fun parseAmountValue(row: RawRow): BigDecimal? {
        if (!mapping.amount.isNullOrBlank()) return parseDecimal(row.cells[mapping.amount])
        val debit = mapping.debit?.let { parseDecimal(row.cells[it]) }?.takeIf { it.signum() != 0 }
        val credit = mapping.credit?.let { parseDecimal(row.cells[it]) }?.takeIf { it.signum() != 0 }
        if (debit != null && credit != null) throw RowValueException("AMBIGUOUS_AMOUNT", "Débit et crédit remplis tous les deux")
        return debit?.abs()?.negate() ?: credit?.abs()
    }

    /** Accepts "12 500", "12.500,50" (decimal ','), "-1,234.56", "(1 500)", "1500-". Rejects anything else. */
    fun parseDecimal(cell: RawCell?): BigDecimal? {
        var s = cell?.text?.trim()?.takeIf { it.isNotEmpty() } ?: return null
        if (cell.kind == CellKind.NUMBER) {
            return s.toBigDecimalOrNull() ?: throw RowValueException("INVALID_AMOUNT", "Montant invalide : « ${s.take(30)} »")
        }
        s = s.replace(Regex("[\\s\\u00A0\\u202F']"), "")
        var negative = false
        if (s.startsWith("(") && s.endsWith(")")) { negative = true; s = s.substring(1, s.length - 1) }
        if (s.endsWith("-")) { negative = true; s = s.dropLast(1) }
        if (s.startsWith("-")) {
            if (negative) throw RowValueException("INVALID_AMOUNT", "Signe du montant invalide")
            negative = true
            s = s.substring(1)
        }
        else if (s.startsWith("+")) s = s.substring(1)
        val dec = mapping.decimalSeparator
        val thousands = if (dec == ",") "." else ","
        val t = Regex.escape(thousands)
        val d = Regex.escape(dec)
        val grouped = Regex("^\\d{1,3}($t\\d{3})+($d\\d+)?$")
        val plain = Regex("^\\d+($d\\d+)?$")
        if (!grouped.matches(s) && !plain.matches(s)) throw RowValueException("INVALID_AMOUNT", "Montant invalide : « ${cell.text!!.take(30)} »")
        val canonical = s.replace(thousands, "").replace(dec, ".")
        val value = BigDecimal(canonical)
        if (value.precision() > 18) throw RowValueException("INVALID_AMOUNT", "Montant hors limites")
        return if (negative) value.negate() else value
    }

    private fun clean(s: String?): String? = s?.replace(Regex("[\\p{Cntrl}&&[^\\t]]"), " ")?.replace('\t', ' ')?.trim()?.replace(Regex(" {2,}"), " ")

    companion object {
        /** Description normalization used in duplicate fingerprints (case/space/accents insensitive). */
        fun fingerprintText(description: String): String =
            java.text.Normalizer.normalize(description.lowercase(), java.text.Normalizer.Form.NFD)
                .replace(Regex("\\p{M}+"), "").replace(Regex("[^a-z0-9]+"), " ").trim()
    }
}
