package com.fincore.shared.infrastructure

import org.slf4j.LoggerFactory
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.stereotype.Component
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.nio.file.Files
import java.nio.file.Path
import java.time.Duration
import java.util.Base64
import javax.crypto.spec.SecretKeySpec

@ConfigurationProperties(prefix = "fincore.crypto.transit")
data class TransitProperties(
    /** Base address, e.g. https://openbao.internal:8200. */
    val address: String = "",
    val mount: String = "transit",
    val keyName: String = "koraya",
    /** Path of a token file kept fresh by an agent (preferred: re-read on every call, so renewals need no restart). */
    val tokenFile: String = "",
    /** Static token, for tests and simple setups only. Exactly one of [token] and [tokenFile]. */
    val token: String = "",
    /** Enterprise/OpenBao namespace, if any. */
    val namespace: String = "",
    val timeout: Duration = Duration.ofSeconds(5),
    /** Plain HTTP is refused unless this is set (local tests only). */
    val allowInsecureHttp: Boolean = false,
)

/**
 * Key-encryption keys held by OpenBao or HashiCorp Vault Transit (ADR-0022): the KEK never leaves the Transit server;
 * the application sends a data key and gets back a ciphertext, and the reverse.
 *
 * - The Transit key must be `aes256-gcm96`, **derived** (each wrap uses the context `koraya-dek:<dekId>`, so a wrapped
 *   data key cannot be swapped for another), **not exportable** and without plaintext backup. This is checked at
 *   startup; the application refuses to start otherwise.
 * - The KEK id is `transit:<key>:v<version>` with the latest version at startup, and every wrap pins that version. After
 *   a rotation in Transit, the next startup sees a new active id and the existing re-wrap step moves every data key to
 *   the new version (audited `crypto.data_key.rewrapped`). Only then may `min_decryption_version` be raised.
 * - Local keys still configured in `fincore.crypto.keys` stay readable, so switching from `local` to `transit` migrates
 *   the data keys at the first startup without downtime; remove the local keys afterwards.
 * - Fail closed: if Transit cannot be reached, startup fails (no data key can be opened anyway). Data keys are cached
 *   by [FieldEncryptor], so Transit is only called at startup and at rotation.
 */
@Component
@ConditionalOnProperty(prefix = "fincore.crypto", name = ["provider"], havingValue = "transit")
class TransitKeyEncryptionProvider(private val props: TransitProperties, crypto: CryptoProperties) : KeyEncryptionProvider {
    private val log = LoggerFactory.getLogger(javaClass)
    private val local: Map<String, SecretKeySpec> = localKeks(crypto)
    private val json = JsonMapper.builder().build()
    private val base: String
    private val http: HttpClient
    private val minDecryptionVersion: Int
    private val latestVersion: Int
    final override val activeKekId: String

    init {
        val uri = URI(props.address.trim().trimEnd('/'))
        require(uri.scheme == "https" || (props.allowInsecureHttp && uri.scheme == "http")) {
            "fincore.crypto.transit.address must be an https:// URL (got scheme '${uri.scheme}')"
        }
        require(props.token.isNotBlank() != props.tokenFile.isNotBlank()) { "Set exactly one of fincore.crypto.transit.token and token-file" }
        require(SEGMENT.matches(props.keyName)) { "Invalid Transit key name" }
        require(props.mount.split('/').all { SEGMENT.matches(it) }) { "Invalid Transit mount path" }
        base = "$uri/v1/${props.mount}"
        http = HttpClient.newBuilder().connectTimeout(props.timeout).followRedirects(HttpClient.Redirect.NEVER).build()

        val key = call("GET", "keys/${props.keyName}", null)
        val type = key.path("type").asString()
        require(type == "aes256-gcm96") { "Transit key '${props.keyName}' must be of type aes256-gcm96 (is $type)" }
        require(key.path("derived").asBoolean()) { "Transit key '${props.keyName}' must be created with derived=true" }
        require(!key.path("exportable").asBoolean()) { "Transit key '${props.keyName}' must not be exportable" }
        require(!key.path("allow_plaintext_backup").asBoolean()) { "Transit key '${props.keyName}' must not allow plaintext backup" }
        latestVersion = key.path("latest_version").asInt()
        minDecryptionVersion = key.path("min_decryption_version").asInt()
        require(latestVersion >= 1) { "Transit key '${props.keyName}' has no version" }
        activeKekId = kekId(latestVersion)
        log.info("Key-encryption keys held by Transit key '{}' (version {}, decryptable from version {}), {} local key(s) kept for migration",
            props.keyName, latestVersion, minDecryptionVersion, local.size)
    }

    override fun wrap(dek: ByteArray, dekId: String): ByteArray {
        val body = mapOf("plaintext" to b64(dek), "context" to b64(dekBinding(dekId)), "key_version" to latestVersion)
        val ciphertext = call("POST", "encrypt/${props.keyName}", body).path("ciphertext").asString()
        check(ciphertext.startsWith("vault:v$latestVersion:")) { "Unexpected Transit ciphertext version" }
        return ciphertext.toByteArray(Charsets.US_ASCII)
    }

    override fun unwrap(kekId: String, wrapped: ByteArray, dekId: String): ByteArray {
        local[kekId]?.let { return Aead.open(it, wrapped, dekBinding(dekId)) }
        val version = transitVersion(kekId) ?: error("key-encryption key '$kekId' is not configured")
        val ciphertext = String(wrapped, Charsets.US_ASCII)
        check(ciphertext.startsWith("vault:v$version:")) { "Wrapped data key $dekId does not match its key-encryption key id $kekId" }
        val plain = call("POST", "decrypt/${props.keyName}", mapOf("ciphertext" to ciphertext, "context" to b64(dekBinding(dekId))))
            .path("plaintext").asString()
        return Base64.getDecoder().decode(plain)
    }

    override fun has(kekId: String): Boolean =
        kekId in local || transitVersion(kekId)?.let { it in minDecryptionVersion..latestVersion } == true

    override fun legacyKey(keyId: String): SecretKeySpec? = local[keyId]

    private fun kekId(version: Int) = "transit:${props.keyName}:v$version"

    private fun transitVersion(kekId: String): Int? {
        val prefix = "transit:${props.keyName}:v"
        return if (kekId.startsWith(prefix)) kekId.removePrefix(prefix).toIntOrNull() else null
    }

    private fun call(method: String, path: String, body: Any?): JsonNode {
        val token = if (props.tokenFile.isNotBlank()) Files.readString(Path.of(props.tokenFile)).trim() else props.token
        val request = HttpRequest.newBuilder(URI("$base/$path")).timeout(props.timeout)
            .header("X-Vault-Token", token)
            .header("X-Vault-Request", "true")
            .apply { if (props.namespace.isNotBlank()) header("X-Vault-Namespace", props.namespace) }
            .method(method, body?.let { HttpRequest.BodyPublishers.ofString(json.writeValueAsString(it)) } ?: HttpRequest.BodyPublishers.noBody())
            .build()
        val response = http.send(request, HttpResponse.BodyHandlers.ofString())
        if (response.statusCode() != 200) {
            // Error bodies carry messages only (never key material); the token is never logged.
            val errors = runCatching { json.readTree(response.body()).path("errors").toString() }.getOrDefault("")
            throw IllegalStateException("Transit $method $path failed: HTTP ${response.statusCode()} ${errors.take(300)}")
        }
        return json.readTree(response.body()).path("data")
    }

    private fun b64(bytes: ByteArray) = Base64.getEncoder().encodeToString(bytes)

    private companion object {
        val SEGMENT = Regex("^[A-Za-z0-9_-]{1,64}$")
    }
}
