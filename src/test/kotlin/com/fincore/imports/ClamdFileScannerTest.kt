package com.fincore.imports

import com.fincore.imports.infrastructure.ClamAvProperties
import com.fincore.imports.infrastructure.ClamdFileScanner
import com.fincore.imports.infrastructure.ScanStatus
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.io.ByteArrayOutputStream
import java.io.DataInputStream
import java.net.InetAddress
import java.net.ServerSocket
import kotlin.concurrent.thread

/** Exercises the INSTREAM protocol against a minimal fake clamd (no real ClamAV engine in this suite). */
class ClamdFileScannerTest {
    // EICAR anti-malware test string (harmless by design), split so this source file is not itself flagged.
    private val eicar = ("X5O!P%@AP[4\\PZX54(P^)7CC)7}\$EICAR" + "-STANDARD-ANTIVIRUS-TEST-FILE!\$H+H*").toByteArray()

    private class FakeClamd(private val reply: (ByteArray) -> String?) : AutoCloseable {
        val socket = ServerSocket(0, 5, InetAddress.getLoopbackAddress())
        var command: String? = null
        var received: ByteArray? = null
        private val worker = thread(isDaemon = true) {
            runCatching {
                socket.accept().use { s ->
                    val input = DataInputStream(s.getInputStream())
                    command = generateSequence { input.read().takeIf { it > 0 } }.map { it.toChar() }.joinToString("")
                    val data = ByteArrayOutputStream()
                    while (true) {
                        val n = input.readInt()
                        if (n == 0) break
                        data.write(input.readNBytes(n))
                    }
                    received = data.toByteArray()
                    reply(data.toByteArray())?.let { s.getOutputStream().write((it + "\u0000").toByteArray()) }
                }
            }
        }
        override fun close() { socket.close(); worker.join(2000) }
    }

    private fun scanner(port: Int, chunk: Int = 16) = ClamdFileScanner(ClamAvProperties(enabled = true, host = "127.0.0.1", port = port, chunkBytes = chunk, readTimeoutMillis = 2000))

    @Test
    fun `clean file streamed in chunks is CLEAN`() {
        FakeClamd { "stream: OK" }.use { clamd ->
            val content = ByteArray(1000) { (it % 251).toByte() }
            assertThat(scanner(clamd.socket.localPort).scan(content)).isEqualTo(ScanStatus.CLEAN)
            assertThat(clamd.command).isEqualTo("zINSTREAM")
            assertThat(clamd.received).isEqualTo(content)
        }
    }

    @Test
    fun `signature found is INFECTED`() {
        FakeClamd { if (it.contentEquals(eicar)) "stream: Eicar-Test-Signature FOUND" else "stream: OK" }.use { clamd ->
            assertThat(scanner(clamd.socket.localPort).scan(eicar)).isEqualTo(ScanStatus.INFECTED)
        }
    }

    @Test
    fun `daemon errors, silence and connection failures are ERROR, never CLEAN`() {
        FakeClamd { "INSTREAM size limit exceeded. ERROR" }.use { assertThat(scanner(it.socket.localPort).scan(eicar)).isEqualTo(ScanStatus.ERROR) }
        FakeClamd { null }.use { assertThat(scanner(it.socket.localPort).scan(eicar)).isEqualTo(ScanStatus.ERROR) }
        val closedPort = ServerSocket(0).use { it.localPort }
        assertThat(scanner(closedPort).scan(eicar)).isEqualTo(ScanStatus.ERROR)
        assertThat(ClamdFileScanner.interpret("stream: OK")).isEqualTo(ScanStatus.CLEAN)
        assertThat(ClamdFileScanner.interpret("garbage")).isEqualTo(ScanStatus.ERROR)
    }
}
