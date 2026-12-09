package com.fincore.developer

import com.fincore.developer.application.WebhookProperties
import com.fincore.developer.domain.WebhookTargetPolicy
import com.fincore.developer.infrastructure.PinnedWebhookSender
import com.fincore.shared.domain.ValidationException
import com.sun.net.httpserver.HttpServer
import com.sun.net.httpserver.HttpsConfigurator
import com.sun.net.httpserver.HttpsServer
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.BeforeAll
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestInstance
import org.junit.jupiter.api.assertThrows
import org.junit.jupiter.api.io.TempDir
import java.io.File
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.URI
import java.security.KeyStore
import java.util.concurrent.CopyOnWriteArrayList
import javax.net.ssl.KeyManagerFactory
import javax.net.ssl.SSLContext
import javax.net.ssl.TrustManagerFactory

/**
 * Outbound webhook hardening (baseline H2, L3): the sender connects to the address the SSRF policy checked and
 * never resolves the host again (DNS rebinding), TLS still authenticates the host name, redirects are not followed,
 * one deadline bounds the call, and only the status line of the response is read.
 */
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class PinnedWebhookSenderTest {
    private val loopback = InetAddress.getLoopbackAddress()
    private val hits = CopyOnWriteArrayList<Pair<String, String>>() // path to Host header
    private lateinit var http: HttpServer
    private lateinit var https: HttpsServer
    private lateinit var clientTls: SSLContext

    @BeforeAll
    fun start(@TempDir dir: File) {
        // Self-signed certificate for "localhost", generated per run with the JDK's keytool.
        val ks = File(dir, "tls.p12")
        val pw = "pw-" + java.util.UUID.randomUUID()
        val keytool = File(System.getProperty("java.home"), "bin/keytool").path
        val p = ProcessBuilder(keytool, "-genkeypair", "-alias", "srv", "-keyalg", "EC", "-groupname", "secp256r1", "-dname", "CN=localhost",
            "-ext", "SAN=dns:localhost", "-validity", "2", "-keystore", ks.path, "-storetype", "PKCS12", "-storepass", pw, "-keypass", pw)
            .redirectErrorStream(true).start()
        check(p.waitFor() == 0) { p.inputStream.readAllBytes().toString(Charsets.UTF_8) }
        val store = KeyStore.getInstance("PKCS12").apply { ks.inputStream().use { load(it, pw.toCharArray()) } }
        val serverTls = SSLContext.getInstance("TLS").apply {
            init(KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm()).apply { init(store, pw.toCharArray()) }.keyManagers, null, null)
        }
        clientTls = SSLContext.getInstance("TLS").apply {
            init(null, TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm()).apply { init(store) }.trustManagers, null)
        }

        http = HttpServer.create(InetSocketAddress(loopback, 0), 0)
        https = HttpsServer.create(InetSocketAddress(loopback, 0), 0).apply { httpsConfigurator = HttpsConfigurator(serverTls) }
        for (server in listOf(http, https)) {
            server.createContext("/") { ex ->
                ex.requestBody.readAllBytes()
                hits += ex.requestURI.path to (ex.requestHeaders.getFirst("Host") ?: "")
                when (ex.requestURI.path) {
                    "/redirect" -> { ex.responseHeaders.add("Location", "http://127.0.0.1:${http.address.port}/internal"); ex.sendResponseHeaders(302, -1) }
                    "/slow" -> { Thread.sleep(3_000); ex.sendResponseHeaders(200, -1) }
                    "/large" -> { ex.sendResponseHeaders(200, 0); ex.responseBody.use { out -> repeat(5 * 1024) { out.write(ByteArray(1024)) } } }
                    else -> ex.sendResponseHeaders(204, -1)
                }
                ex.close()
            }
            server.executor = java.util.concurrent.Executors.newCachedThreadPool()
            server.start()
        }
    }

    @AfterAll
    fun stop() {
        http.stop(0)
        https.stop(0)
    }

    private fun sender(timeoutMillis: Long = 2_000) =
        PinnedWebhookSender(WebhookProperties(allowLoopbackHttp = true, connectTimeoutMillis = 1_000, requestTimeoutMillis = timeoutMillis), clientTls)

    private val headers = mapOf("Content-Type" to "application/json", "Fincore-Event-Id" to "e1")

    @Test
    fun `connects to the checked address and never resolves the host again (DNS rebinding)`() {
        // ".invalid" never resolves (RFC 2606): a request can only arrive if the sender used the pinned address.
        val url = URI("http://rebind.invalid:${http.address.port}/hook")
        val r = sender().send(url, listOf(loopback), headers, "{}")
        assertThat(r.statusCode).isEqualTo(204)
        assertThat(hits).contains("/hook" to "rebind.invalid:${http.address.port}")
    }

    @Test
    fun `a rebinding resolver cannot redirect the connection after the check`() {
        // First answer (the check): a public address. Any later answer would be internal, but the sender never asks.
        var calls = 0
        val policy = WebhookTargetPolicy(false, setOf(443)) { calls++; listOf(InetAddress.getByName(if (calls == 1) "93.184.216.34" else "127.0.0.1")) }
        val checked = policy.check(policy.parse("https://hooks.example.com/x"))
        assertThat(checked.map { it.hostAddress }).containsExactly("93.184.216.34")
        assertThat(calls).isEqualTo(1)
    }

    @Test
    fun `TLS authenticates the host name even though the address is pinned`() {
        val ok = sender().send(URI("https://localhost:${https.address.port}/tls"), listOf(loopback), headers, "{}")
        assertThat(ok.statusCode).isEqualTo(204)
        val wrongName = sender().send(URI("https://attacker.invalid:${https.address.port}/tls"), listOf(loopback), headers, "{}")
        assertThat(wrongName.statusCode).isNull()
        assertThat(wrongName.error).isEqualTo("TLS error")
    }

    @Test
    fun `redirects are not followed`() {
        hits.clear()
        val r = sender().send(URI("http://127.0.0.1:${http.address.port}/redirect"), listOf(loopback), headers, "{}")
        assertThat(r.statusCode).isEqualTo(302)
        assertThat(r.success).isFalse()
        assertThat(hits.map { it.first }).containsExactly("/redirect")
    }

    @Test
    fun `one deadline bounds the whole call`() {
        val started = System.nanoTime()
        val r = sender(timeoutMillis = 500).send(URI("http://127.0.0.1:${http.address.port}/slow"), listOf(loopback), headers, "{}")
        assertThat(r.error).isEqualTo("Timeout")
        assertThat((System.nanoTime() - started) / 1_000_000).isLessThan(2_000)
    }

    @Test
    fun `only the status line of a large response is read`() {
        val r = sender().send(URI("http://127.0.0.1:${http.address.port}/large"), listOf(loopback), headers, "{}")
        assertThat(r.statusCode).isEqualTo(200)
    }

    @Test
    fun `header injection is refused`() {
        assertThrows<IllegalArgumentException> {
            sender().send(URI("http://127.0.0.1:${http.address.port}/x"), listOf(loopback), mapOf("X" to "a\r\nInjected: 1"), "{}")
        }
    }

    @Test
    fun `only allowed ports are accepted for https targets`() {
        val policy = WebhookTargetPolicy(false, setOf(443)) { listOf(InetAddress.getByName("93.184.216.34")) }
        assertThat(policy.parse("https://hooks.example.com/x").host).isEqualTo("hooks.example.com")
        assertThat(policy.parse("https://hooks.example.com:443/x").port).isEqualTo(443)
        for (url in listOf("https://hooks.example.com:22/x", "https://hooks.example.com:6379/", "https://hooks.example.com:8443/")) {
            assertThrows<ValidationException>(url) { policy.parse(url) }
        }
        assertThat(WebhookTargetPolicy(false, setOf(443, 8443)) { emptyList() }.parse("https://hooks.example.com:8443/").port).isEqualTo(8443)
    }
}
