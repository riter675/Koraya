package com.fincore.keymanagement

import com.fincore.identity.application.MfaService
import com.fincore.shared.infrastructure.CryptoProperties
import com.fincore.shared.infrastructure.FieldEncryptor
import com.fincore.shared.infrastructure.TransitKeyEncryptionProvider
import com.fincore.shared.infrastructure.TransitProperties
import com.fincore.support.IntegrationTest
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.transaction.support.TransactionTemplate
import org.testcontainers.containers.GenericContainer
import org.testcontainers.containers.wait.strategy.Wait
import org.testcontainers.utility.DockerImageName
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.nio.file.Files
import java.util.UUID

/**
 * Key-encryption keys in OpenBao Transit (ADR-0022), against a real OpenBao server in dev mode. Covers the startup
 * policy checks, the binding of each wrapped data key, the migration from local keys, and a Transit key rotation.
 */
class TransitKeyEncryptionIT : IntegrationTest() {
    @Autowired lateinit var encryptor: FieldEncryptor
    @Autowired @Qualifier("requiresNewTransactionTemplate") lateinit var requiresNew: TransactionTemplate
    @Autowired lateinit var props: CryptoProperties

    companion object {
        private val rootToken = "bao-" + UUID.randomUUID()
        val bao: GenericContainer<*> by lazy {
            GenericContainer(DockerImageName.parse("openbao/openbao:2.4.1@sha256:597f62847dd382382056a1d6704d50465908c2040038c4611832a23269a67112"))
                .withCommand("server", "-dev")
                .withEnv("BAO_DEV_ROOT_TOKEN_ID", rootToken)
                .withExposedPorts(8200)
                .waitingFor(Wait.forHttp("/v1/sys/health").forStatusCode(200))
                .also { it.start() }
                .also { admin(it, "POST", "sys/mounts/transit", """{"type":"transit"}""") }
        }

        private fun address(c: GenericContainer<*>) = "http://${c.host}:${c.getMappedPort(8200)}"

        fun admin(c: GenericContainer<*> = bao, method: String, path: String, body: String? = null): String {
            val req = HttpRequest.newBuilder(URI("${address(c)}/v1/$path")).header("X-Vault-Token", rootToken)
                .method(method, body?.let { HttpRequest.BodyPublishers.ofString(it) } ?: HttpRequest.BodyPublishers.noBody()).build()
            val res = HttpClient.newHttpClient().send(req, HttpResponse.BodyHandlers.ofString())
            check(res.statusCode() in 200..299) { "$method $path -> ${res.statusCode()} ${res.body()}" }
            return res.body()
        }
    }

    private fun newKey(derived: Boolean = true, exportable: Boolean = false): String {
        val name = "k" + UUID.randomUUID().toString().take(8)
        admin(method = "POST", path = "transit/keys/$name", body = """{"type":"aes256-gcm96","derived":$derived,"exportable":$exportable}""")
        return name
    }

    private fun transit(key: String, crypto: CryptoProperties = CryptoProperties(), insecure: Boolean = true, tokenFile: String = "") =
        TransitKeyEncryptionProvider(
            TransitProperties(address = address(bao), keyName = key, token = if (tokenFile.isBlank()) rootToken else "",
                tokenFile = tokenFile, allowInsecureHttp = insecure),
            crypto,
        )

    @Test
    fun `startup refuses an unsafe key or transport`() {
        assertThatThrownBy { transit(newKey(derived = false)) }.hasMessageContaining("derived=true")
        assertThatThrownBy { transit(newKey(exportable = true)) }.hasMessageContaining("must not be exportable")
        assertThatThrownBy { transit(newKey(), insecure = false) }.hasMessageContaining("https://")
        assertThatThrownBy { transit("missing-key") }.hasMessageContaining("HTTP 404")
        assertThatThrownBy {
            TransitKeyEncryptionProvider(TransitProperties(address = address(bao), keyName = newKey(), token = "not-a-token", allowInsecureHttp = true), CryptoProperties())
        }.hasMessageContaining("HTTP 403")
    }

    @Test
    fun `wrapped data keys are bound to their id and never stored in clear`() {
        val kek = transit(newKey())
        val dek = ByteArray(32) { it.toByte() }
        val wrapped = kek.wrap(dek, "dek-a")
        assertThat(String(wrapped)).startsWith("vault:v1:")
        assertThat(kek.activeKekId).endsWith(":v1")
        assertThat(kek.unwrap(kek.activeKekId, wrapped, "dek-a")).isEqualTo(dek)
        assertThatThrownBy { kek.unwrap(kek.activeKekId, wrapped, "dek-b") }.hasMessageContaining("HTTP 400")
        assertThat(kek.has("transit:other:v1")).isFalse()
    }

    @Test
    fun `token file is re-read on each call, so a renewed token needs no restart`() {
        val file = Files.createTempFile("bao-token", "")
        try {
            Files.writeString(file, rootToken + "\n")
            val kek = transit(newKey(), tokenFile = file.toString())
            Files.writeString(file, "revoked-token")
            assertThatThrownBy { kek.wrap(ByteArray(32), "x") }.hasMessageContaining("HTTP 403")
            Files.writeString(file, rootToken)
            assertThat(kek.unwrap(kek.activeKekId, kek.wrap(ByteArray(32), "x"), "x")).hasSize(32)
        } finally {
            Files.deleteIfExists(file)
        }
    }

    @Test
    fun `migration from local keys, then Transit rotation, re-wrap every data key and keep values readable`() {
        val s = api.signUp()
        check(api.post("/api/v1/auth/mfa/totp/enroll", null, s.accessToken).status == 200)
        val blob = jdbc.sql("SELECT secret_encrypted FROM mfa_totp_factor WHERE user_id = :u").param("u", s.userId).query(ByteArray::class.java).single()!!
        val seed = encryptor.decrypt(blob, MfaService.secretContext(s.userId))

        val snapshot = adminJdbc.sql("SELECT id, kek_id, wrapped_key FROM data_encryption_key WHERE status <> 'DESTROYED'")
            .query { rs, _ -> Triple(rs.getString(1), rs.getString(2), rs.getBytes(3)) }.list()
        val key = newKey()
        try {
            // 1. Switch to Transit while the local keys are still configured: the data keys move to Transit.
            val migrating = FieldEncryptor(jdbc, requiresNew, transit(key, props), props).also { it.prepareKeys() }
            assertThat(kekIds()).containsExactly("transit:$key:v1")
            assertThat(migrating.decrypt(blob, MfaService.secretContext(s.userId))).isEqualTo(seed)

            // 2. The local keys can then be removed.
            val transitOnly = FieldEncryptor(jdbc, requiresNew, transit(key), props).also { it.prepareKeys() }
            assertThat(transitOnly.decrypt(blob, MfaService.secretContext(s.userId))).isEqualTo(seed)

            // 3. Rotate in Transit; the next start re-wraps to v2, after which v1 can be retired.
            admin(method = "POST", path = "transit/keys/$key/rotate")
            FieldEncryptor(jdbc, requiresNew, transit(key), props).prepareKeys()
            assertThat(kekIds()).containsExactly("transit:$key:v2")
            admin(method = "POST", path = "transit/keys/$key/config", body = """{"min_decryption_version":2}""")
            val afterRetire = FieldEncryptor(jdbc, requiresNew, transit(key), props).also { it.prepareKeys() }
            assertThat(afterRetire.decrypt(blob, MfaService.secretContext(s.userId))).isEqualTo(seed)
            assertThat(adminJdbc.sql("SELECT count(*) FROM audit_event WHERE action = 'crypto.data_key.rewrapped' AND metadata->>'toKek' = :k")
                .param("k", "transit:$key:v2").query(Long::class.java).single()).isPositive()

            // A data key still wrapped by a retired version stops the start instead of failing later.
            assertThat(transit(key).has("transit:$key:v1")).isFalse()
        } finally {
            // Back to the local wrapping the rest of the suite uses (the data keys themselves never changed).
            for ((id, kek, wrapped) in snapshot) {
                adminJdbc.sql("UPDATE data_encryption_key SET kek_id = :k, wrapped_key = :w WHERE id = :id")
                    .param("k", kek).param("w", wrapped).param("id", id).update()
            }
            encryptor.refresh()
        }
        assertThat(encryptor.decrypt(blob, MfaService.secretContext(s.userId))).isEqualTo(seed)
    }

    @org.springframework.boot.context.properties.EnableConfigurationProperties(CryptoProperties::class, TransitProperties::class)
    class ProviderConfig

    @Test
    fun `configuration selects exactly one provider, local by default`() {
        val runner = org.springframework.boot.test.context.runner.ApplicationContextRunner()
            .withUserConfiguration(ProviderConfig::class.java, com.fincore.shared.infrastructure.LocalKeyEncryptionProvider::class.java,
                TransitKeyEncryptionProvider::class.java)
            .withPropertyValues("fincore.crypto.active-key-id=k1", "fincore.crypto.keys.k1=" + java.util.Base64.getEncoder().encodeToString(ByteArray(32)))
        runner.run { ctx ->
            assertThat(ctx.getBeansOfType(com.fincore.shared.infrastructure.KeyEncryptionProvider::class.java).values.single())
                .isInstanceOf(com.fincore.shared.infrastructure.LocalKeyEncryptionProvider::class.java)
        }
        runner.withPropertyValues("fincore.crypto.provider=transit", "fincore.crypto.transit.address=" + address(bao),
            "fincore.crypto.transit.key-name=" + newKey(), "fincore.crypto.transit.token=" + rootToken, "fincore.crypto.transit.allow-insecure-http=true")
            .run { ctx ->
                val provider = ctx.getBeansOfType(com.fincore.shared.infrastructure.KeyEncryptionProvider::class.java).values.single()
                assertThat(provider).isInstanceOf(TransitKeyEncryptionProvider::class.java)
                assertThat(provider.has("k1")).isTrue() // local key kept readable for the migration
            }
    }

    private fun kekIds() =
        adminJdbc.sql("SELECT DISTINCT kek_id FROM data_encryption_key WHERE status <> 'DESTROYED'").query(String::class.java).list()
}
