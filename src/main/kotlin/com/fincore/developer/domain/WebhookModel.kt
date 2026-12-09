package com.fincore.developer.domain

import com.fincore.shared.domain.ValidationException
import java.net.Inet4Address
import java.net.Inet6Address
import java.net.InetAddress
import java.net.URI
import java.util.HexFormat
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/** Events a webhook endpoint can subscribe to. `webhook.ping` is only sent on request. */
object WebhookEvents {
    const val PING = "webhook.ping"
    val SUBSCRIBABLE: Set<String> = linkedSetOf(
        "import.completed", "import.rejected",
        "expense.submitted", "expense.approved", "expense.rejected", "expense.paid",
        "reconciliation.match.confirmed",
    )
    const val API_VERSION = "2026-12-01"
}

/**
 * Signature sent in `Fincore-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256(secret, "<t>.<raw body>")>`.
 * Receivers recompute it over the raw body, compare in constant time and reject old timestamps (replay).
 */
object WebhookSignature {
    fun sign(secret: String, timestamp: Long, body: String): String {
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(secret.toByteArray(Charsets.UTF_8), "HmacSHA256"))
        return HexFormat.of().formatHex(mac.doFinal("$timestamp.$body".toByteArray(Charsets.UTF_8)))
    }

    fun header(secret: String, timestamp: Long, body: String) = "t=$timestamp,v1=${sign(secret, timestamp, body)}"
}

class BlockedTargetException(message: String) : RuntimeException(message)

/**
 * SSRF policy for webhook targets. URLs must be https, without credentials or fragment, and EVERY address
 * the host resolves to must be publicly routable: loopback, private, link-local (cloud metadata), CGNAT,
 * multicast, documentation, NAT64 and reserved ranges are refused. The check runs at registration and again
 * before each delivery (DNS can change). [allowLoopbackHttp] exists for local development and tests only:
 * it admits http:// and loopback addresses, nothing else.
 */
class WebhookTargetPolicy(
    private val allowLoopbackHttp: Boolean,
    /** Allowed destination ports; empty means any. Loopback development targets are exempt. */
    private val allowedPorts: Set<Int> = setOf(443),
    private val resolver: (String) -> List<InetAddress> = { InetAddress.getAllByName(it).toList() },
) {

    fun parse(raw: String): URI {
        val url = raw.trim()
        if (url.isEmpty() || url.length > 2048) throw invalid("url must be 1-2048 characters")
        val uri = try { URI(url) } catch (e: Exception) { throw invalid("url is not a valid URI") }
        val scheme = uri.scheme?.lowercase()
        if (scheme != "https" && !(allowLoopbackHttp && scheme == "http")) throw invalid("url must use https")
        if (uri.rawUserInfo != null) throw invalid("url must not contain credentials")
        if (uri.rawFragment != null) throw invalid("url must not contain a fragment")
        if (uri.host.isNullOrBlank()) throw invalid("url must have a host")
        if (uri.port != -1 && uri.port !in 1..65535) throw invalid("url port is invalid")
        val port = if (uri.port != -1) uri.port else if (scheme == "https") 443 else 80
        if (scheme == "https" && allowedPorts.isNotEmpty() && port !in allowedPorts) throw invalid("url port is not allowed")
        return uri
    }

    /** Resolves the host and checks every address; returns them so callers can log what was checked. */
    fun check(uri: URI): List<InetAddress> {
        val host = uri.host.removePrefix("[").removeSuffix("]")
        val addresses = try { resolver(host) } catch (e: Exception) { throw BlockedTargetException("host does not resolve") }
        if (addresses.isEmpty()) throw BlockedTargetException("host does not resolve")
        val http = uri.scheme.equals("http", ignoreCase = true)
        for (a in addresses) {
            val loopbackAllowed = allowLoopbackHttp && a.isLoopbackAddress
            if (http && !loopbackAllowed) throw BlockedTargetException("http is only allowed for loopback in development")
            if (!loopbackAllowed && isForbidden(a)) throw BlockedTargetException("target address is not publicly routable")
        }
        return addresses
    }

    private fun invalid(msg: String) = ValidationException(msg, code = "INVALID_WEBHOOK_URL", fieldErrors = mapOf("url" to msg))

    companion object {
        private val V4_BLOCKS = listOf(
            "0.0.0.0/8", "10.0.0.0/8", "100.64.0.0/10", "127.0.0.0/8", "169.254.0.0/16", "172.16.0.0/12", "192.0.0.0/24",
            "192.0.2.0/24", "192.88.99.0/24", "192.168.0.0/16", "198.18.0.0/15", "198.51.100.0/24", "203.0.113.0/24", "224.0.0.0/4", "240.0.0.0/4",
        ).map(::cidr)
        private val V6_BLOCKS = listOf(
            // IPv4-mapped addresses (::ffff:a.b.c.d) are returned by Java as Inet4Address and checked as IPv4.
            "::/96", "64:ff9b::/96", "64:ff9b:1::/48", "100::/64", "2001::/23", "2001:db8::/32", "2002::/16",
            "fc00::/7", "fe80::/10", "fec0::/10", "ff00::/8",
        ).map(::cidr)

        fun isForbidden(a: InetAddress): Boolean {
            if (a.isAnyLocalAddress || a.isLoopbackAddress || a.isLinkLocalAddress || a.isSiteLocalAddress || a.isMulticastAddress) return true
            val blocks = when (a) { is Inet4Address -> V4_BLOCKS; is Inet6Address -> V6_BLOCKS; else -> return true }
            return blocks.any { it.contains(a) }
        }

        private class Cidr(val network: ByteArray, val prefix: Int) {
            fun contains(a: InetAddress): Boolean {
                val bytes = a.address
                if (bytes.size != network.size) return false
                var bits = prefix
                for (i in bytes.indices) {
                    if (bits <= 0) return true
                    val mask = if (bits >= 8) 0xFF else (0xFF shl (8 - bits)) and 0xFF
                    if ((bytes[i].toInt() and mask) != (network[i].toInt() and mask)) return false
                    bits -= 8
                }
                return true
            }
        }

        private fun cidr(s: String): Cidr {
            val (ip, len) = s.split('/')
            return Cidr(InetAddress.getByName(ip).address, len.toInt())
        }
    }
}
