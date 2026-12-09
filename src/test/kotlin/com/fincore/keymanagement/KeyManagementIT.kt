package com.fincore.keymanagement

import com.fincore.developer.application.WebhookService
import com.fincore.identity.application.MfaService
import com.fincore.shared.infrastructure.Aead
import com.fincore.shared.infrastructure.CryptoProperties
import com.fincore.shared.infrastructure.FieldEncryptor
import com.fincore.shared.infrastructure.LocalKeyEncryptionProvider
import com.fincore.support.IntegrationTest
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.transaction.support.TransactionTemplate
import java.util.Base64
import java.util.UUID
import javax.crypto.AEADBadTagException
import javax.crypto.spec.SecretKeySpec

/** Envelope encryption, context binding and key rotation (ADR-0021). */
class KeyManagementIT : IntegrationTest() {
    @Autowired lateinit var encryptor: FieldEncryptor
    @Autowired lateinit var rotation: KeyRotationService
    @Autowired @Qualifier("requiresNewTransactionTemplate") lateinit var requiresNew: TransactionTemplate
    @Autowired lateinit var tx: TransactionTemplate
    @Autowired lateinit var props: CryptoProperties

    private val testKek by lazy { Base64.getDecoder().decode(props.keys.getValue("test")) }
    private val otherKek: String = Base64.getEncoder().encodeToString(ByteArray(32) { 7 })

    private fun userWithPendingFactor(): UUID {
        val s = api.signUp()
        check(api.post("/api/v1/auth/mfa/totp/enroll", null, s.accessToken).status == 200)
        return s.userId
    }

    private fun stored(userId: UUID): ByteArray =
        jdbc.sql("SELECT secret_encrypted FROM mfa_totp_factor WHERE user_id = :u").param("u", userId).query(ByteArray::class.java).single()!!

    @Test
    fun `new values are under the active data key and bound to their row`() {
        val a = userWithPendingFactor()
        val b = userWithPendingFactor()
        val blobA = stored(a)
        assertThat(blobA[0]).isEqualTo(FieldEncryptor.FORMAT_2)
        assertThat(encryptor.keyIdOf(blobA)).isEqualTo(encryptor.activeKeyId)
        assertThat(encryptor.decrypt(blobA, MfaService.secretContext(a))).hasSize(20)
        // The same ciphertext placed in another row (or read for another purpose) does not decrypt.
        assertThatThrownBy { encryptor.decrypt(blobA, MfaService.secretContext(b)) }.isInstanceOf(AEADBadTagException::class.java)
        assertThatThrownBy { encryptor.decrypt(blobA, WebhookService.secretContext(a)) }.isInstanceOf(AEADBadTagException::class.java)
        // The data key itself is stored wrapped only.
        val wrapped = jdbc.sql("SELECT wrapped_key FROM data_encryption_key WHERE id = :id").param("id", encryptor.activeKeyId).query(ByteArray::class.java).single()!!
        assertThat(wrapped).hasSize(12 + 32 + 16)
    }

    @Test
    fun `values written before envelope encryption stay readable and are migrated`() {
        val user = userWithPendingFactor()
        val seed = ByteArray(20) { it.toByte() }
        // Format 1: [keyIdLength][keyId][iv][ciphertext+tag], configured key used directly, no context.
        val legacy = byteArrayOf(4) + "test".toByteArray() + Aead.seal(SecretKeySpec(testKek, "AES"), seed, null)
        jdbc.sql("UPDATE mfa_totp_factor SET secret_encrypted = :s WHERE user_id = :u").param("s", legacy).param("u", user).update()
        assertThat(encryptor.decrypt(legacy, MfaService.secretContext(user))).isEqualTo(seed)
        assertThat(rotation.inventory()).containsKey("legacy:test")

        val report = rotation.run()
        assertThat(report.reencrypted).isGreaterThanOrEqualTo(1)
        assertThat(report.valuesByKey.keys).noneMatch { it.startsWith("legacy:") }
        assertThat(encryptor.keyIdOf(stored(user))).isEqualTo(encryptor.activeKeyId)
        assertThat(encryptor.decrypt(stored(user), MfaService.secretContext(user))).isEqualTo(seed)
    }

    @Test
    fun `an expired data key is retired, values move to the new key, and the old key is destroyed`() {
        val user = userWithPendingFactor()
        val seed = encryptor.decrypt(stored(user), MfaService.secretContext(user))
        val old = encryptor.activeKeyId
        adminJdbc.sql("UPDATE data_encryption_key SET created_at = now() - interval '2 years' WHERE id = :id").param("id", old).update()

        encryptor.prepareKeys()
        val fresh = encryptor.activeKeyId
        assertThat(fresh).isNotEqualTo(old)
        assertThat(status(old)).isEqualTo("RETIRED")
        assertThat(encryptor.decrypt(stored(user), MfaService.secretContext(user))).`as`("retired key still decrypts").isEqualTo(seed)

        val report = rotation.run()
        assertThat(report.destroyedKeys).contains(old)
        assertThat(status(old)).isEqualTo("DESTROYED")
        assertThat(adminJdbc.sql("SELECT wrapped_key IS NULL FROM data_encryption_key WHERE id = :id").param("id", old).query(Boolean::class.java).single()).isTrue()
        assertThat(encryptor.keyIdOf(stored(user))).isEqualTo(fresh)
        assertThat(encryptor.decrypt(stored(user), MfaService.secretContext(user))).isEqualTo(seed)
        for (action in listOf("crypto.data_key.retired", "crypto.data_key.created", "crypto.data_key.destroyed")) {
            assertThat(adminJdbc.sql("SELECT count(*) FROM audit_event WHERE action = :a").param("a", action).query(Long::class.java).single()).`as`(action).isPositive()
        }
    }

    private fun status(id: String) = adminJdbc.sql("SELECT status FROM data_encryption_key WHERE id = :id").param("id", id).query(String::class.java).single()

    private fun encryptorWith(keys: Map<String, String>, active: String): FieldEncryptor {
        val p = CryptoProperties(keys = keys, activeKeyId = active)
        return FieldEncryptor(jdbc, requiresNew, LocalKeyEncryptionProvider(p), p)
    }

    @Test
    fun `key-encryption key rotation re-wraps data keys, and a missing key-encryption key stops the start`() {
        val user = userWithPendingFactor()
        val seed = encryptor.decrypt(stored(user), MfaService.secretContext(user))
        val testB64 = props.keys.getValue("test")

        // A deployment that lost the key wrapping the data keys must not start.
        assertThatThrownBy { encryptorWith(mapOf("k2" to otherKek), "k2").prepareKeys() }.hasMessageContaining("not configured")

        try {
            encryptorWith(mapOf("test" to testB64, "k2" to otherKek), "k2").prepareKeys()
            assertThat(adminJdbc.sql("SELECT DISTINCT kek_id FROM data_encryption_key WHERE status <> 'DESTROYED'").query(String::class.java).list()).containsExactly("k2")
            // The old KEK is no longer needed: an encryptor knowing only k2 reads existing values.
            val onlyNew = encryptorWith(mapOf("k2" to otherKek), "k2").also { it.prepareKeys() }
            assertThat(onlyNew.decrypt(stored(user), MfaService.secretContext(user))).isEqualTo(seed)
            assertThat(adminJdbc.sql("SELECT count(*) FROM audit_event WHERE action = 'crypto.data_key.rewrapped'").query(Long::class.java).single()).isPositive()
        } finally {
            // Back to the configuration the rest of the suite runs with.
            encryptorWith(mapOf("test" to testB64, "k2" to otherKek), "test").prepareKeys()
            encryptor.refresh()
        }
    }

    @Test
    fun `a wrapped data key cannot be swapped for another id, and tenants cannot read key material`() {
        val kek = LocalKeyEncryptionProvider(props)
        val wrapped = kek.wrap(ByteArray(32) { 1 }, "dek-a")
        assertThat(kek.unwrap("test", wrapped, "dek-a")).hasSize(32)
        assertThatThrownBy { kek.unwrap("test", wrapped, "dek-b") }.isInstanceOf(AEADBadTagException::class.java)

        assertThatThrownBy {
            tx.executeWithoutResult {
                jdbc.sql("SELECT set_config('app.org_id', :o, true)").param("o", UUID.randomUUID().toString()).query(String::class.java).single()
                jdbc.sql("SET LOCAL ROLE fincore_app").update()
                jdbc.sql("SELECT count(*) FROM data_encryption_key").query(Long::class.java).single()
            }
        }.rootCause().hasMessageContaining("permission denied")
    }
}
