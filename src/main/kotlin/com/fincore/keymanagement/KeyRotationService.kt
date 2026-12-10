package com.fincore.keymanagement

import com.fincore.developer.application.WebhookService
import com.fincore.expenses.application.ReceiptService
import com.fincore.identity.application.MfaService
import com.fincore.shared.infrastructure.FieldEncryptor
import io.micrometer.core.instrument.Gauge
import io.micrometer.core.instrument.MeterRegistry
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.scheduling.annotation.EnableScheduling
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Component
import org.springframework.stereotype.Service
import org.springframework.transaction.support.TransactionTemplate
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicLong

/**
 * Completes key rotation (ADR-0021): rewrites every encrypted field that is not under the active data key (older data
 * keys and format-1 values encrypted directly with a configured key), binding it to its row context on the way, then
 * destroys retired data keys that no value references any more. Batches are small and each row is updated only if it
 * still holds the ciphertext that was read (a concurrent change wins). Exposes `fincore.crypto.encrypted_values` per
 * key so an operator can see when an old key may be removed.
 */
@Service
class KeyRotationService(
    private val jdbc: JdbcClient,
    private val encryptor: FieldEncryptor,
    @Qualifier("requiresNewTransactionTemplate") private val tx: TransactionTemplate,
    private val meters: MeterRegistry,
) {
    private val log = LoggerFactory.getLogger(javaClass)

    /** An encrypted column and how to build the encryption context of one of its rows. */
    private data class Field(val table: String, val idColumn: String, val column: String, val context: (UUID) -> String)

    private val fields = listOf(
        Field("webhook_endpoint", "id", "secret_encrypted", WebhookService::secretContext),
        Field("mfa_totp_factor", "user_id", "secret_encrypted", MfaService::secretContext),
    )

    /**
     * Encrypted files: the protecting key is kept in its own column, so stale rows are found by an index instead of
     * reading every file into memory.
     */
    private data class BlobField(val table: String, val column: String, val context: (UUID) -> String)

    private val blobFields = listOf(
        BlobField("expense_receipt", "content_encrypted", ReceiptService::contentContext),
    )

    private val counts = ConcurrentHashMap<String, AtomicLong>()

    data class Report(val reencrypted: Int, val destroyedKeys: List<String>, val valuesByKey: Map<String, Long>)

    fun run(batchSize: Int = 200): Report {
        var total = 0
        for (f in fields) {
            while (true) {
                val n = reencryptBatch(f, batchSize)
                total += n
                if (n < batchSize) break
            }
        }
        for (f in blobFields) {
            while (true) {
                val n = reencryptBlobBatch(f, minOf(batchSize, 20))
                total += n
                if (n == 0) break
            }
        }
        val byKey = inventory()
        val destroyed = jdbc.sql("SELECT id FROM data_encryption_key WHERE status = 'RETIRED'").query(String::class.java).list().filterNotNull()
            .filter { (byKey[it] ?: 0L) == 0L }
        destroyed.forEach { encryptor.destroy(it) }
        if (total > 0 || destroyed.isNotEmpty()) log.info("Key rotation: {} value(s) re-encrypted, data key(s) destroyed: {}", total, destroyed)
        publish(byKey)
        return Report(total, destroyed, byKey)
    }

    private fun reencryptBatch(f: Field, limit: Int): Int {
        val active = encryptor.activeKeyId
        val rows = jdbc.sql("SELECT ${f.idColumn}, ${f.column} FROM ${f.table} ORDER BY ${f.idColumn}")
            .query { rs, _ -> rs.getObject(1, UUID::class.java) to rs.getBytes(2) }.list()
            .filter { encryptor.keyIdOf(it.second) != active }
            .take(limit)
        var done = 0
        for ((id, old) in rows) {
            val ctx = f.context(id)
            val fresh = encryptor.encrypt(encryptor.decrypt(old, ctx), ctx)
            val updated = tx.execute {
                jdbc.sql("UPDATE ${f.table} SET ${f.column} = :new WHERE ${f.idColumn} = :id AND ${f.column} = :old")
                    .param("new", fresh).param("id", id).param("old", old).update()
            } ?: 0
            done += updated
        }
        return done
    }

    private fun reencryptBlobBatch(f: BlobField, limit: Int): Int {
        val active = encryptor.activeKeyId
        val ids = jdbc.sql("SELECT id FROM ${f.table} WHERE key_id <> :active ORDER BY id LIMIT :n")
            .param("active", active).param("n", limit).query(UUID::class.java).list().filterNotNull()
        var done = 0
        for (id in ids) {
            val (old, oldKey) = jdbc.sql("SELECT ${f.column}, key_id FROM ${f.table} WHERE id = :id").param("id", id)
                .query { rs, _ -> rs.getBytes(1) to rs.getString(2) }.optional().orElse(null) ?: continue
            val ctx = f.context(id)
            val fresh = encryptor.encrypt(encryptor.decrypt(old, ctx), ctx)
            done += tx.execute {
                jdbc.sql("UPDATE ${f.table} SET ${f.column} = :new, key_id = :key WHERE id = :id AND key_id = :oldKey")
                    .param("new", fresh).param("key", encryptor.keyIdOf(fresh)).param("id", id).param("oldKey", oldKey).update()
            } ?: 0
        }
        return done
    }

    /** Number of encrypted values per protecting key (data key id, or `legacy:<id>`). */
    fun inventory(): Map<String, Long> {
        val result = mutableMapOf<String, Long>()
        for (f in fields) {
            jdbc.sql("SELECT ${f.column} FROM ${f.table}").query { rs, _ -> rs.getBytes(1) }.list()
                .forEach { result.merge(encryptor.keyIdOf(it), 1L, Long::plus) }
        }
        for (f in blobFields) {
            jdbc.sql("SELECT key_id, count(*) FROM ${f.table} GROUP BY key_id").query { rs, _ -> rs.getString(1) to rs.getLong(2) }.list()
                .forEach { (k, n) -> result.merge(k, n, Long::plus) }
        }
        return result
    }

    private fun publish(byKey: Map<String, Long>) {
        counts.keys.forEach { k -> if (k !in byKey) counts[k]?.set(0) }
        byKey.forEach { (key, n) ->
            counts.computeIfAbsent(key) { k ->
                AtomicLong().also { Gauge.builder("fincore.crypto.encrypted_values", it) { v -> v.get().toDouble() }.tag("key", k).register(meters) }
            }.set(n)
        }
    }
}

@Configuration
@EnableScheduling
@ConditionalOnProperty(prefix = "fincore.crypto", name = ["reencrypt-enabled"], havingValue = "true", matchIfMissing = true)
class KeyRotationSchedulingConfig {
    @Component
    @ConditionalOnProperty(prefix = "fincore.crypto", name = ["reencrypt-enabled"], havingValue = "true", matchIfMissing = true)
    class KeyRotationScheduler(private val rotation: KeyRotationService) {
        private val log = LoggerFactory.getLogger(javaClass)

        @Scheduled(initialDelayString = "\${fincore.crypto.reencrypt-initial-delay-ms:30000}", fixedDelayString = "\${fincore.crypto.reencrypt-interval-ms:3600000}")
        fun run() {
            try {
                rotation.run()
            } catch (e: Exception) {
                log.error("Key rotation run failed", e)
            }
        }
    }
}
