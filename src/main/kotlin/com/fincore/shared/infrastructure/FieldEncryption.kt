package com.fincore.shared.infrastructure

import org.slf4j.LoggerFactory
import org.springframework.beans.factory.SmartInitializingSingleton
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Component
import org.springframework.transaction.support.TransactionTemplate
import java.security.SecureRandom
import java.time.Duration
import java.time.Instant
import java.util.Base64
import java.util.UUID
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

@ConfigurationProperties(prefix = "fincore.crypto")
data class CryptoProperties(
    /** Key-encryption keys: id -> base64 of 32 bytes. Supplied by the environment (or a secret manager), never committed. */
    val keys: Map<String, String> = emptyMap(),
    /** KEK used to wrap new or re-wrapped data keys. */
    val activeKeyId: String = "",
    /** A data key older than this is retired at startup and replaced; the re-encryption job then migrates values. */
    val dataKeyMaxAge: Duration = Duration.ofDays(365),
    /** Who holds the key-encryption keys: `local` (process memory, from [keys]) or `transit` (OpenBao/Vault, ADR-0022). */
    val provider: String = "local",
)

/**
 * Port to whatever holds the key-encryption keys (ADR-0021). [LocalKeyEncryptionProvider] keeps them in process
 * memory from configuration; [TransitKeyEncryptionProvider] delegates to OpenBao/Vault Transit (wrap/unwrap never
 * expose the KEK itself). Wrapping binds the data key id as associated data, so a wrapped key cannot be swapped for another.
 */
interface KeyEncryptionProvider {
    val activeKekId: String
    fun wrap(dek: ByteArray, dekId: String): ByteArray
    fun unwrap(kekId: String, wrapped: ByteArray, dekId: String): ByteArray
    fun has(kekId: String): Boolean
    /** Format-1 values were encrypted directly with a configured key; kept readable until re-encrypted. */
    fun legacyKey(keyId: String): SecretKeySpec?
}

/** Configured local key-encryption keys. Blank entries are unconfigured placeholders (e.g. an unset environment variable). */
internal fun localKeks(props: CryptoProperties): Map<String, SecretKeySpec> =
    props.keys.filterValues { it.isNotBlank() }.mapValues { (id, b64) ->
        val raw = Base64.getDecoder().decode(b64)
        require(raw.size == 32) { "Encryption key '$id' must be 32 bytes (base64 of 256 bits)" }
        SecretKeySpec(raw, "AES")
    }

/** Associated data binding a wrapped data key to its id (local AES-GCM AAD, Transit derivation context). */
internal fun dekBinding(dekId: String): ByteArray = "koraya-dek:$dekId".toByteArray()

@Component
@ConditionalOnProperty(prefix = "fincore.crypto", name = ["provider"], havingValue = "local", matchIfMissing = true)
class LocalKeyEncryptionProvider(props: CryptoProperties) : KeyEncryptionProvider {
    private val keks: Map<String, SecretKeySpec> = localKeks(props)
    override val activeKekId: String = props.activeKeyId

    init {
        require(activeKekId in keks) { "fincore.crypto.keys must define a non-empty value for the active key '${props.activeKeyId}'" }
    }

    override fun wrap(dek: ByteArray, dekId: String): ByteArray = Aead.seal(keks.getValue(activeKekId), dek, dekBinding(dekId))
    override fun unwrap(kekId: String, wrapped: ByteArray, dekId: String): ByteArray =
        Aead.open(keks[kekId] ?: error("key-encryption key '$kekId' is not configured"), wrapped, dekBinding(dekId))
    override fun has(kekId: String) = kekId in keks
    override fun legacyKey(keyId: String): SecretKeySpec? = keks[keyId]
}

/** AES-256-GCM with a random 96-bit IV: output is iv || ciphertext || tag. */
internal object Aead {
    private val random = SecureRandom()
    fun seal(key: SecretKeySpec, plain: ByteArray, aad: ByteArray?): ByteArray {
        val iv = ByteArray(12).also { random.nextBytes(it) }
        val c = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.ENCRYPT_MODE, key, GCMParameterSpec(128, iv)); aad?.let { updateAAD(it) } }
        return iv + c.doFinal(plain)
    }
    fun open(key: SecretKeySpec, sealed: ByteArray, aad: ByteArray?, offset: Int = 0): ByteArray {
        val c = Cipher.getInstance("AES/GCM/NoPadding").apply {
            init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, sealed, offset, 12)); aad?.let { updateAAD(it) }
        }
        return c.doFinal(sealed, offset + 12, sealed.size - offset - 12)
    }
}

/**
 * Field encryption for secrets that must be recoverable (TOTP seeds, webhook signing secrets), ADR-0021.
 *
 * Format 2: `[0xFE][dekIdLength][dekId][iv:12][ciphertext+tag]`, encrypted with a data key and bound to a [context]
 * (table, column and row identifier) as AES-GCM associated data: a ciphertext copied into another row or column no
 * longer decrypts. Format 1 (`[keyIdLength][keyId][iv][ciphertext+tag]`, key used directly, no context) is still read
 * so existing values keep working until the re-encryption job rewrites them.
 *
 * Data keys live in `data_encryption_key`, wrapped by the active key-encryption key. At startup the service unwraps
 * them, re-wraps any key still wrapped by a non-active KEK (KEK rotation), and creates a new data key when none is
 * active or the active one is older than [CryptoProperties.dataKeyMaxAge] (data key rotation). Key operations are
 * written to the audit trail as system events.
 */
@Component
class FieldEncryptor(
    private val jdbc: JdbcClient,
    @Qualifier("requiresNewTransactionTemplate") private val tx: TransactionTemplate,
    private val kek: KeyEncryptionProvider,
    private val props: CryptoProperties,
) : SmartInitializingSingleton {
    private val log = LoggerFactory.getLogger(javaClass)
    private val random = SecureRandom()

    @Volatile private var dataKeys: Map<String, SecretKeySpec> = emptyMap()
    @Volatile private var activeDataKeyId: String? = null

    val activeKeyId: String get() = activeDataKeyId ?: refresh().let { activeDataKeyId!! }

    override fun afterSingletonsInstantiated() {
        prepareKeys()
    }

    fun encrypt(plain: ByteArray, context: String): ByteArray {
        val id = activeKeyId
        val idBytes = id.toByteArray(Charsets.UTF_8)
        return byteArrayOf(FORMAT_2, idBytes.size.toByte()) + idBytes + Aead.seal(dataKey(id), plain, context.toByteArray(Charsets.UTF_8))
    }

    fun decrypt(blob: ByteArray, context: String): ByteArray {
        if (blob[0] == FORMAT_2) {
            val idLen = blob[1].toInt()
            val id = String(blob, 2, idLen, Charsets.UTF_8)
            return Aead.open(dataKey(id), blob, context.toByteArray(Charsets.UTF_8), offset = 2 + idLen)
        }
        val idLen = blob[0].toInt()
        val keyId = String(blob, 1, idLen, Charsets.UTF_8)
        val key = kek.legacyKey(keyId) ?: throw IllegalStateException("Unknown encryption key id")
        return Aead.open(key, blob, null, offset = 1 + idLen)
    }

    /** Key that protects [blob]: a data key id, or `legacy:<id>` for format 1. */
    fun keyIdOf(blob: ByteArray): String =
        if (blob[0] == FORMAT_2) String(blob, 2, blob[1].toInt(), Charsets.UTF_8) else "legacy:" + String(blob, 1, blob[0].toInt(), Charsets.UTF_8)

    private fun dataKey(id: String): SecretKeySpec = dataKeys[id] ?: refresh().let { dataKeys[id] } ?: throw IllegalStateException("Unknown data key id")

    /** Unwraps every usable data key (another instance may have created one since). */
    @Synchronized
    fun refresh() {
        val rows = jdbc.sql("SELECT id, kek_id, wrapped_key, status FROM data_encryption_key WHERE status <> 'DESTROYED'")
            .query { rs, _ -> Row(rs.getString(1), rs.getString(2), rs.getBytes(3), rs.getString(4)) }.list()
        dataKeys = rows.associate { it.id to SecretKeySpec(kek.unwrap(it.kekId, it.wrapped, it.id), "AES") }
        activeDataKeyId = rows.singleOrNull { it.status == "ACTIVE" }?.id
    }

    private data class Row(val id: String, val kekId: String, val wrapped: ByteArray, val status: String)

    /** KEK re-wrap and data key rotation, serialized across instances by an advisory lock. */
    fun prepareKeys() {
        tx.executeWithoutResult {
            jdbc.sql("SELECT pg_advisory_xact_lock(hashtextextended('koraya.data-keys', 0))").query(Any::class.java).list()
            val rows = jdbc.sql("SELECT id, kek_id, wrapped_key, status, created_at FROM data_encryption_key WHERE status <> 'DESTROYED'")
                .query { rs, _ -> Row(rs.getString(1), rs.getString(2), rs.getBytes(3), rs.getString(4)) to rs.getTimestamp(5).toInstant() }.list()
            val missing = rows.map { it.first }.filter { !kek.has(it.kekId) }
            check(missing.isEmpty()) {
                "Data key(s) ${missing.map { it.id }} are wrapped by key-encryption key(s) ${missing.map { it.kekId }.distinct()} that are not configured"
            }
            for ((row, _) in rows.filter { it.first.kekId != kek.activeKekId }) {
                val plain = kek.unwrap(row.kekId, row.wrapped, row.id)
                jdbc.sql("UPDATE data_encryption_key SET kek_id = :k, wrapped_key = :w WHERE id = :id")
                    .param("k", kek.activeKekId).param("w", kek.wrap(plain, row.id)).param("id", row.id).update()
                auditKeyEvent("crypto.data_key.rewrapped", row.id, mapOf("fromKek" to row.kekId, "toKek" to kek.activeKekId))
            }
            val active = rows.firstOrNull { it.first.status == "ACTIVE" }
            if (active == null || active.second.isBefore(Instant.now().minus(props.dataKeyMaxAge))) {
                if (active != null) {
                    jdbc.sql("UPDATE data_encryption_key SET status = 'RETIRED', retired_at = now() WHERE id = :id").param("id", active.first.id).update()
                    auditKeyEvent("crypto.data_key.retired", active.first.id, mapOf("reason" to "max age reached"))
                }
                val id = "dek-" + UUID.randomUUID().toString().take(8) + "-" + Instant.now().epochSecond
                val material = ByteArray(32).also { random.nextBytes(it) }
                jdbc.sql("INSERT INTO data_encryption_key (id, kek_id, wrapped_key, status) VALUES (:id, :k, :w, 'ACTIVE')")
                    .param("id", id).param("k", kek.activeKekId).param("w", kek.wrap(material, id)).update()
                material.fill(0)
                auditKeyEvent("crypto.data_key.created", id, mapOf("kek" to kek.activeKekId))
                log.info("Created data encryption key {} wrapped by {}", id, kek.activeKekId)
            }
        }
        refresh()
    }

    /** Marks a retired data key destroyed: its wrapped material is erased, values under it become unreadable. */
    fun destroy(id: String) {
        tx.executeWithoutResult {
            val n = jdbc.sql("UPDATE data_encryption_key SET status = 'DESTROYED', wrapped_key = NULL, kek_id = NULL, destroyed_at = now() WHERE id = :id AND status = 'RETIRED'")
                .param("id", id).update()
            if (n == 1) auditKeyEvent("crypto.data_key.destroyed", id, emptyMap())
        }
        refresh()
    }

    private fun auditKeyEvent(action: String, keyId: String, metadata: Map<String, Any?>) {
        jdbc.sql(
            """
            INSERT INTO audit_event (id, occurred_at, action, object_type, object_id, outcome, metadata)
            VALUES (:id, now(), :action, 'data_encryption_key', :key, 'SUCCESS', CAST(:m AS jsonb))
            """.trimIndent(),
        ).param("id", UUID.randomUUID()).param("action", action).param("key", keyId).param("m", Json.write(metadata)).update()
    }

    companion object {
        const val FORMAT_2: Byte = 0xFE.toByte()
    }
}
