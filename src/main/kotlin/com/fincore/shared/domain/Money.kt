package com.fincore.shared.domain

import java.math.BigDecimal
import java.util.Currency

/**
 * Monetary amount in integer minor units (e.g. XOF has 0 decimals: 12 500 FCFA -> 12500;
 * EUR has 2 decimals: 12.50 EUR -> 1250). Floating point is never used.
 */
data class Money(val amountMinor: Long, val currency: String) {
    init {
        require(CurrencyCodes.isValid(currency)) { "Invalid ISO 4217 currency code" }
    }

    companion object {
        /** 2^53 - 1: largest integer every JSON client represents exactly. */
        const val MAX_EXACT_MINOR = 9_007_199_254_740_991L

        /**
         * Converts a decimal amount to minor units. Rejects amounts carrying more precision
         * than the currency allows instead of rounding silently.
         */
        fun fromDecimal(amount: BigDecimal, currency: String): Money {
            val digits = CurrencyCodes.minorDigits(currency)
            val stripped = amount.stripTrailingZeros()
            if (stripped.scale() > digits) {
                throw ValidationException(
                    "Amount $amount has more decimal places than $currency allows ($digits)",
                    code = "INVALID_AMOUNT_PRECISION",
                )
            }
            val minor = try {
                amount.movePointRight(digits).setScale(0).longValueExact()
            } catch (e: ArithmeticException) {
                throw ValidationException("Amount is out of range", code = "INVALID_AMOUNT")
            }
            // Every amount must travel through JSON exactly: clients parsing JSON numbers as IEEE doubles (browsers)
            // are exact only up to 2^53 - 1. 90 000 billion XOF or 90 billion EUR per line is far beyond SME scale.
            if (minor > MAX_EXACT_MINOR || minor < -MAX_EXACT_MINOR) {
                throw ValidationException("Amount is out of range", code = "INVALID_AMOUNT")
            }
            return Money(minor, currency)
        }
    }
}

object CurrencyCodes {
    private val pattern = Regex("^[A-Z]{3}$")

    fun isValid(code: String?): Boolean {
        if (code == null || !pattern.matches(code)) return false
        return try {
            Currency.getInstance(code)
            true
        } catch (e: IllegalArgumentException) {
            false
        }
    }

    fun minorDigits(code: String): Int {
        val digits = Currency.getInstance(code).defaultFractionDigits
        // Pseudo-currencies (XAU, XXX...) report -1: they are not accepted for transactions.
        if (digits < 0) throw ValidationException("Currency $code is not supported", code = "INVALID_CURRENCY")
        return digits
    }

    fun requireValid(code: String?): String {
        if (!isValid(code)) throw ValidationException("Invalid currency code", code = "INVALID_CURRENCY")
        minorDigits(code!!)
        return code
    }
}
