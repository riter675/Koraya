package com.fincore.developer.infrastructure

import com.fincore.developer.application.SendResult
import com.fincore.developer.application.WebhookProperties
import com.fincore.developer.application.WebhookSender
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.stereotype.Component
import java.io.InputStream
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.Socket
import java.net.SocketTimeoutException
import java.net.URI
import javax.net.ssl.SNIHostName
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLException
import javax.net.ssl.SSLSocket

/**
 * Webhook HTTP client that connects ONLY to addresses already checked by the SSRF policy (DNS-rebinding defence):
 * the host name is never resolved again. TLS still verifies the certificate against the host name (SNI + HTTPS
 * endpoint identification), so pinning the address does not weaken server authentication.
 *
 * Minimal HTTP/1.1: one POST with Content-Length and `Connection: close`; only the status line is read (at most
 * [MAX_STATUS_LINE] bytes), the rest of the response is never consumed; redirects are not followed (a 3xx is a
 * failed attempt); one deadline covers connect, TLS handshake, write and read. Errors are reduced to a category,
 * never echoing remote content or internal addresses.
 */
@Component
class PinnedWebhookSender(
    private val props: WebhookProperties,
    private val sslContext: SSLContext,
) : WebhookSender {
    @Autowired constructor(props: WebhookProperties) : this(props, SSLContext.getDefault())

    override fun send(url: URI, addresses: List<InetAddress>, headers: Map<String, String>, body: String): SendResult {
        require(addresses.isNotEmpty()) { "no checked address" }
        val https = url.scheme.equals("https", ignoreCase = true)
        val host = url.host.removePrefix("[").removeSuffix("]")
        val port = if (url.port != -1) url.port else if (https) 443 else 80
        val deadline = System.nanoTime() + props.requestTimeoutMillis * 1_000_000

        var lastError = "Connection error"
        for (address in addresses) {
            val raw = Socket()
            try {
                raw.connect(InetSocketAddress(address, port), remaining(deadline, props.connectTimeoutMillis))
                val socket = if (https) tls(raw, host, port, deadline) else raw.also { it.soTimeout = remaining(deadline) }
                socket.use { s ->
                    s.getOutputStream().apply { write(request(url, host, port, https, headers, body)); flush() }
                    s.soTimeout = remaining(deadline)
                    return SendResult(statusLine(s.getInputStream()), null)
                }
            } catch (e: SocketTimeoutException) {
                raw.close()
                return SendResult(null, "Timeout")
            } catch (e: SSLException) {
                raw.close()
                return SendResult(null, "TLS error")
            } catch (e: MalformedResponse) {
                raw.close()
                return SendResult(null, "Invalid HTTP response")
            } catch (e: java.io.IOException) {
                raw.close()
                lastError = "Connection error (${e.javaClass.simpleName})"
                if (System.nanoTime() >= deadline) return SendResult(null, "Timeout")
            }
        }
        return SendResult(null, lastError)
    }

    private fun tls(raw: Socket, host: String, port: Int, deadline: Long): SSLSocket {
        val s = sslContext.socketFactory.createSocket(raw, host, port, true) as SSLSocket
        s.sslParameters = s.sslParameters.apply {
            endpointIdentificationAlgorithm = "HTTPS"
            protocols = arrayOf("TLSv1.3", "TLSv1.2")
            if (!isIpLiteral(host)) serverNames = listOf(SNIHostName(host))
        }
        s.soTimeout = remaining(deadline)
        s.startHandshake()
        return s
    }

    private fun request(url: URI, host: String, port: Int, https: Boolean, headers: Map<String, String>, body: String): ByteArray {
        val target = (url.rawPath?.ifEmpty { null } ?: "/") + (url.rawQuery?.let { "?$it" } ?: "")
        val defaultPort = if (https) 443 else 80
        val hostHeader = (if (host.contains(':')) "[$host]" else host) + (if (port != defaultPort) ":$port" else "")
        val payload = body.toByteArray(Charsets.UTF_8)
        val head = StringBuilder("POST $target HTTP/1.1\r\nHost: $hostHeader\r\n")
        for ((k, v) in headers) {
            require(k.none { it == '\r' || it == '\n' || it == ':' } && v.none { it == '\r' || it == '\n' }) { "invalid header" }
            head.append(k).append(": ").append(v).append("\r\n")
        }
        head.append("Content-Length: ").append(payload.size).append("\r\nConnection: close\r\n\r\n")
        return head.toString().toByteArray(Charsets.US_ASCII) + payload
    }

    private class MalformedResponse : java.io.IOException()

    /** Reads `HTTP/1.x NNN …` up to the first CRLF, refusing anything longer than [MAX_STATUS_LINE]. */
    private fun statusLine(input: InputStream): Int {
        val line = StringBuilder()
        while (line.length < MAX_STATUS_LINE) {
            val b = input.read()
            if (b == -1 || b == '\n'.code) break
            if (b != '\r'.code) line.append(b.toChar())
        }
        val m = STATUS.matchEntire(line) ?: throw MalformedResponse()
        return m.groupValues[1].toInt()
    }

    private fun remaining(deadline: Long, cap: Long = Long.MAX_VALUE): Int {
        val left = (deadline - System.nanoTime()) / 1_000_000
        if (left <= 0) throw SocketTimeoutException("deadline")
        return minOf(left, cap).coerceAtMost(Int.MAX_VALUE.toLong()).toInt()
    }

    private fun isIpLiteral(host: String) = host.contains(':') || host.all { it.isDigit() || it == '.' }

    companion object {
        const val MAX_STATUS_LINE = 8192
        private val STATUS = Regex("""HTTP/1\.[01] (\d{3})(?: .*)?""")
    }
}
