package com.fincore.shared

import com.fincore.identity.domain.Base32
import com.fincore.identity.domain.PasswordPolicy
import com.fincore.identity.domain.Totp
import com.fincore.shared.domain.Money
import com.fincore.shared.domain.ValidationException
import com.fincore.audit.application.AuditService
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import java.math.BigDecimal

class MoneyTest {
    @Test
    fun `XOF has no minor unit - 12 500 FCFA is stored as 12500`() {
        assertThat(Money.fromDecimal(BigDecimal("12500"), "XOF").amountMinor).isEqualTo(12500)
        assertThat(Money.fromDecimal(BigDecimal("12500.00"), "XOF").amountMinor).isEqualTo(12500)
    }

    @Test
    fun `EUR uses two decimals`() {
        assertThat(Money.fromDecimal(BigDecimal("12.5"), "EUR").amountMinor).isEqualTo(1250)
        assertThat(Money.fromDecimal(BigDecimal("-0.01"), "EUR").amountMinor).isEqualTo(-1)
    }

    @Test
    fun `excess precision is rejected, never rounded`() {
        assertThrows<ValidationException> { Money.fromDecimal(BigDecimal("12500.5"), "XOF") }
        assertThrows<ValidationException> { Money.fromDecimal(BigDecimal("1.005"), "EUR") }
    }

    @Test
    fun `overflow and invalid currencies are rejected`() {
        assertThrows<ValidationException> { Money.fromDecimal(BigDecimal("1e30"), "XOF") }
        assertThrows<IllegalArgumentException> { Money(1, "ABC") }
        assertThrows<ValidationException> { Money.fromDecimal(BigDecimal("1"), "XXX") }
    }

    @Test
    fun `amounts stay within the range every JSON client reads exactly`() {
        assertThat(Money.fromDecimal(BigDecimal("9007199254740991"), "XOF").amountMinor).isEqualTo(9_007_199_254_740_991L)
        assertThat(Money.fromDecimal(BigDecimal("-9007199254740991"), "XOF").amountMinor).isEqualTo(-9_007_199_254_740_991L)
        assertThat(Money.fromDecimal(BigDecimal("90071992547409.91"), "EUR").amountMinor).isEqualTo(9_007_199_254_740_991L)
        for (tooLarge in listOf("9007199254740992", "-9007199254740992", "9223372036854775807")) {
            assertThat(assertThrows<ValidationException>(tooLarge) { Money.fromDecimal(BigDecimal(tooLarge), "XOF") }.code).isEqualTo("INVALID_AMOUNT")
        }
        assertThat(assertThrows<ValidationException> { Money.fromDecimal(BigDecimal("90071992547409.92"), "EUR") }.code).isEqualTo("INVALID_AMOUNT")
    }
}

class TotpTest {
    // RFC 6238 Appendix B test vectors (SHA-1), truncated to 6 digits.
    private val secret = "12345678901234567890".toByteArray()

    @Test
    fun `matches RFC 6238 vectors`() {
        assertThat(Totp.code(secret, Totp.step(59))).isEqualTo("287082")
        assertThat(Totp.code(secret, Totp.step(1111111109))).isEqualTo("081804")
        assertThat(Totp.code(secret, Totp.step(1111111111))).isEqualTo("050471")
        assertThat(Totp.code(secret, Totp.step(2000000000))).isEqualTo("279037")
    }

    @Test
    fun `replay of an already used step is refused`() {
        val now = 1_700_000_000L
        val code = Totp.code(secret, Totp.step(now))
        val step = Totp.verify(secret, code, now, lastUsedStep = 0)
        assertThat(step).isEqualTo(Totp.step(now))
        assertThat(Totp.verify(secret, code, now, lastUsedStep = step!!)).isNull()
    }

    @Test
    fun `window accepts adjacent step only`() {
        val now = 1_700_000_000L
        assertThat(Totp.verify(secret, Totp.code(secret, Totp.step(now) + 1), now, 0)).isNotNull()
        assertThat(Totp.verify(secret, Totp.code(secret, Totp.step(now) + 3), now, 0)).isNull()
        assertThat(Totp.verify(secret, "12a456", now, 0)).isNull()
    }

    @Test
    fun `base32 round trip`() {
        val data = ByteArray(20) { it.toByte() }
        assertThat(Base32.decode(Base32.encode(data))).isEqualTo(data)
        assertThat(Base32.encode("12345678901234567890".toByteArray())).isEqualTo("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ")
    }
}

class PasswordPolicyTest {
    @Test
    fun `enforces length, blocklist and email containment`() {
        assertThrows<ValidationException> { PasswordPolicy.validate("short", "a@b.tg") }
        assertThrows<ValidationException> { PasswordPolicy.validate("password1234", "a@b.tg") }
        assertThrows<ValidationException> { PasswordPolicy.validate("aaaaaaaaaaaaaaaa", "a@b.tg") }
        assertThrows<ValidationException> { PasswordPolicy.validate("kofi.mensah-2026!", "kofi.mensah@b.tg") }
        PasswordPolicy.validate("Correct-Horse-Battery-42", "kofi@b.tg")
    }
}

class AuditSanitizerTest {
    @Test
    fun `secrets are redacted recursively`() {
        val out = AuditService.sanitize(mapOf("password" to "x", "nested" to mapOf("refreshToken" to "y", "ok" to 1), "role" to "OWNER"))
        assertThat(out["password"]).isEqualTo("[REDACTED]")
        assertThat((out["nested"] as Map<*, *>)["refreshToken"]).isEqualTo("[REDACTED]")
        assertThat((out["nested"] as Map<*, *>)["ok"]).isEqualTo(1)
        assertThat(out["role"]).isEqualTo("OWNER")
    }
}
