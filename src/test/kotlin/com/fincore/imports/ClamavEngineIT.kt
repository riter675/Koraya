package com.fincore.imports

import com.fincore.imports.infrastructure.ClamAvProperties
import com.fincore.imports.infrastructure.ClamdFileScanner
import com.fincore.imports.infrastructure.ScanStatus
import org.apache.poi.xssf.usermodel.XSSFWorkbook
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.BeforeAll
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestInstance
import org.testcontainers.containers.GenericContainer
import org.testcontainers.containers.wait.strategy.Wait
import org.testcontainers.utility.DockerImageName
import java.io.ByteArrayOutputStream
import java.time.Duration
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

/**
 * The scanner against a REAL ClamAV engine (same pinned image as docker-compose.yml), not the fake clamd of
 * [ClamdFileScannerTest]. Tagged "engine": excluded from `./gradlew test` because the image is ~400 MB and clamd needs
 * about a minute to load its signatures. Run with `./gradlew engineTest`.
 */
@Tag("engine")
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class ClamavEngineIT {
    // EICAR anti-malware test string (harmless by design), split so this source file is not itself flagged.
    private val eicar = ("X5O!P%@AP[4\\PZX54(P^)7CC)7}\$EICAR" + "-STANDARD-ANTIVIRUS-TEST-FILE!\$H+H*").toByteArray()

    private val clamd = GenericContainer(
        DockerImageName.parse("clamav/clamav:1.4@sha256:918b668d446b43590ab99ed418b987b38dd8785a938a8d6e15f6836961458a83"),
    ).withExposedPorts(3310)
        .withEnv("CLAMAV_NO_FRESHCLAMD", "true") // use the signatures shipped in the image: no download, reproducible
        .waitingFor(Wait.forListeningPort().withStartupTimeout(Duration.ofMinutes(5)))

    private lateinit var scanner: ClamdFileScanner

    @BeforeAll
    fun start() {
        clamd.start()
        scanner = ClamdFileScanner(ClamAvProperties(enabled = true, host = clamd.host, port = clamd.getMappedPort(3310)))
    }

    @AfterAll
    fun stop() = clamd.stop()

    @Test
    fun `clean CSV is CLEAN`() {
        assertThat(scanner.scan("date;libelle;montant\n2026-11-02;Loyer;-350000\n".toByteArray())).isEqualTo(ScanStatus.CLEAN)
    }

    @Test
    fun `EICAR is INFECTED`() {
        assertThat(scanner.scan(eicar)).isEqualTo(ScanStatus.INFECTED)
    }

    @Test
    fun `EICAR inside an XLSX-like zip is INFECTED (the engine unpacks archives)`() {
        val zip = ByteArrayOutputStream().also { b ->
            ZipOutputStream(b).use { z -> z.putNextEntry(ZipEntry("xl/media/payload.bin")); z.write(eicar); z.closeEntry() }
        }.toByteArray()
        assertThat(scanner.scan(zip)).isEqualTo(ScanStatus.INFECTED)
    }

    @Test
    fun `real XLSX is CLEAN`() {
        val xlsx = ByteArrayOutputStream().also { b ->
            XSSFWorkbook().use { wb -> wb.createSheet("Releve").createRow(0).createCell(0).setCellValue("Montant"); wb.write(b) }
        }.toByteArray()
        assertThat(scanner.scan(xlsx)).isEqualTo(ScanStatus.CLEAN)
    }

    @Test
    fun `a file at the 10 MB upload limit is accepted by the engine`() {
        // The application caps uploads at 10 MB. Above clamd's StreamMaxLength the engine answers "size limit exceeded"
        // (ERROR, so the import would be refused): the image default must accept the full limit.
        assertThat(scanner.scan(ByteArray(10 * 1024 * 1024) { 'a'.code.toByte() })).isEqualTo(ScanStatus.CLEAN)
    }

    @Test
    fun `engine unreachable is ERROR, never CLEAN`() {
        val dead = ClamdFileScanner(ClamAvProperties(enabled = true, host = "127.0.0.1", port = 1, connectTimeoutMillis = 500))
        assertThat(dead.scan(eicar)).isEqualTo(ScanStatus.ERROR)
    }
}
