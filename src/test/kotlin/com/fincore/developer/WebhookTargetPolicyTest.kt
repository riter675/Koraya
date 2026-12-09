package com.fincore.developer

import com.fincore.developer.domain.BlockedTargetException
import com.fincore.developer.domain.WebhookSignature
import com.fincore.developer.domain.WebhookTargetPolicy
import com.fincore.shared.domain.ValidationException
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertDoesNotThrow
import org.junit.jupiter.api.assertThrows
import java.net.InetAddress

class WebhookTargetPolicyTest {
    /** Resolves every host to fixed literals: no real DNS in unit tests. */
    private fun policy(vararg ips: String, loopback: Boolean = false) =
        WebhookTargetPolicy(loopback, setOf(443)) { ips.map { InetAddress.getByName(it) } }

    @Test
    fun `non-public addresses are refused, including cloud metadata and encodings of loopback`() {
        val blocked = listOf(
            "127.0.0.1", "10.1.2.3", "172.16.5.4", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1",
            "255.255.255.255", "198.18.0.1", "192.0.2.10", "::1", "::", "fe80::1", "fd00::1", "fc00::5", "ff02::1",
            "::ffff:127.0.0.1", "::ffff:10.0.0.1", "64:ff9b::a00:1", "2001:db8::1", "::7f00:1",
        )
        for (ip in blocked) {
            assertThat(WebhookTargetPolicy.isForbidden(InetAddress.getByName(ip))).`as`(ip).isTrue()
        }
        for (ip in listOf("93.184.216.34", "8.8.8.8", "41.207.160.1", "2606:4700:4700::1111", "2a00:1450:4007:80b::200e")) {
            assertThat(WebhookTargetPolicy.isForbidden(InetAddress.getByName(ip))).`as`(ip).isFalse()
        }
    }

    @Test
    fun `every resolved address must be public`() {
        val uri = policy().parse("https://hooks.example.com/fincore")
        assertDoesNotThrow { policy("93.184.216.34").check(uri) }
        // DNS answer mixing a public and a private address (rebinding attempt) is refused as a whole.
        assertThrows<BlockedTargetException> { policy("93.184.216.34", "10.0.0.7").check(uri) }
        assertThrows<BlockedTargetException> { WebhookTargetPolicy(false) { throw java.net.UnknownHostException() }.check(uri) }
    }

    @Test
    fun `url syntax rules`() {
        val p = policy("93.184.216.34")
        for (bad in listOf("http://hooks.example.com/", "ftp://hooks.example.com/", "https://user:pw@hooks.example.com/", "https://hooks.example.com/#frag",
                "https:///nohost", "not a url", "")) {
            assertThat(assertThrows<ValidationException>(bad) { p.parse(bad) }.code).isEqualTo("INVALID_WEBHOOK_URL")
        }
        assertThat(p.parse(" https://hooks.example.com/a?b=c ").toString()).isEqualTo("https://hooks.example.com/a?b=c")
        // Outbound ports are restricted (443 by default, configurable through fincore.webhooks.allowed-ports).
        assertThat(assertThrows<ValidationException> { p.parse("https://hooks.example.com:8443/a") }.code).isEqualTo("INVALID_WEBHOOK_URL")
    }

    @Test
    fun `development mode admits loopback http only`() {
        val dev = policy("127.0.0.1", loopback = true)
        assertDoesNotThrow { dev.check(dev.parse("http://127.0.0.1:9000/hook")) }
        assertThrows<BlockedTargetException> { policy("10.0.0.1", loopback = true).let { it.check(it.parse("http://10.0.0.1/")) } }
        assertThrows<BlockedTargetException> { policy("93.184.216.34", loopback = true).let { it.check(it.parse("http://hooks.example.com/")) } }
    }

    @Test
    fun `signature is HMAC-SHA256 over timestamp dot body`() {
        // Reference value computed independently: printf '1700000000.{"a":1}' | openssl dgst -sha256 -hmac whsec_test
        assertThat(WebhookSignature.header("whsec_test", 1_700_000_000, """{"a":1}"""))
            .isEqualTo("t=1700000000,v1=38877139021993b830af32feea6e18a8da83eb2f6e49ee50bd9e4cf4ca4d3789")
        assertThat(WebhookSignature.sign("whsec_test", 1_700_000_001, """{"a":1}"""))
            .isNotEqualTo(WebhookSignature.sign("whsec_test", 1_700_000_000, """{"a":1}"""))
    }
}
