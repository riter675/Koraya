package com.fincore.notifications

import com.fincore.expenses.application.ReceiptService
import com.fincore.keymanagement.KeyRotationService
import com.fincore.retention.RetentionService
import com.fincore.shared.infrastructure.FieldEncryptor
import com.fincore.support.IntegrationTest
import com.fincore.support.OrgFixture
import com.fincore.support.RecordingPushSender
import com.fincore.support.Session
import com.fincore.support.items
import com.fincore.support.orgWithAccounts
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.util.UUID

/** Backend support for the mobile app (ADR-0023): expense receipts and push notifications. */
class MobileSupportIT : IntegrationTest() {
    @Autowired lateinit var push: RecordingPushSender
    @Autowired lateinit var encryptor: FieldEncryptor
    @Autowired lateinit var rotation: KeyRotationService
    @Autowired lateinit var retention: RetentionService

    private data class Team(val fx: OrgFixture, val operator: Session, val manager: Session, val viewer: Session) {
        val base get() = "/api/v1/organizations/${fx.orgId}"
    }

    @BeforeEach
    fun reset() {
        push.sent.clear()
        push.unregistered.clear()
    }

    private fun team(): Team {
        val fx = api.orgWithAccounts()
        val operator = api.signUp()
        val manager = api.signUp()
        val viewer = api.signUp()
        api.addMember(fx.owner, fx.orgId, operator, "OPERATOR")
        api.addMember(fx.owner, fx.orgId, manager, "FINANCE_MANAGER")
        api.addMember(fx.owner, fx.orgId, viewer, "VIEWER")
        return Team(fx, operator, manager, viewer)
    }

    private fun draft(t: Team): String {
        val r = api.post("${t.base}/expenses", mapOf(
            "description" to "Taxi aéroport", "amount" to "8500", "currency" to "XOF", "expenseDate" to "2026-11-20",
        ), t.operator.accessToken)
        check(r.status == 201) { r.raw }
        return r.text("id")
    }

    /** A minimal JPEG: SOI marker, a few bytes, EOI. Unique per call so duplicates are deliberate. */
    private fun jpeg(seed: Int = 0) = byteArrayOf(0xFF.toByte(), 0xD8.toByte(), 0xFF.toByte(), 0xE0.toByte()) +
        "receipt-$seed-${UUID.randomUUID()}".toByteArray() + byteArrayOf(0xFF.toByte(), 0xD9.toByte())

    private fun token(label: String) = "ExponentPushToken[${label}-${UUID.randomUUID().toString().take(12)}]"

    private fun register(s: Session, token: String, platform: String = "ANDROID") =
        api.put("/api/v1/me/push-devices", mapOf("token" to token, "platform" to platform), s.accessToken)

    // --- Receipts --------------------------------------------------------------------------------

    @Test
    fun `the author attaches receipts to a draft, readers download them, and they are encrypted at rest`() {
        val t = team()
        val id = draft(t)
        val bytes = jpeg()
        val up = api.upload("${t.base}/expenses/$id/receipts", "../../ticket taxi.jpg", bytes, emptyMap(), t.operator.accessToken)
        assertThat(up.status).isEqualTo(201)
        assertThat(up.text("contentType")).isEqualTo("image/jpeg")
        assertThat(up.text("fileName")).isEqualTo("ticket taxi.jpg")
        assertThat(up.text("scanStatus")).isEqualTo("NOT_CONFIGURED")
        val receiptId = up.text("id")

        assertThat(api.get("${t.base}/expenses/$id", t.viewer.accessToken).json("receiptCount").asInt()).isEqualTo(1)
        val list = api.get("${t.base}/expenses/$id/receipts", t.viewer.accessToken)
        assertThat(list.status).isEqualTo(200)
        assertThat(list.body!!.items().map { it.get("id").asString() }).containsExactly(receiptId)

        val download = mvc.perform(
            org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("${t.base}/expenses/$id/receipts/$receiptId/content")
                .header("Authorization", "Bearer ${t.viewer.accessToken}"),
        ).andReturn().response
        assertThat(download.status).isEqualTo(200)
        assertThat(download.contentAsByteArray).isEqualTo(bytes)
        assertThat(download.contentType).isEqualTo("image/jpeg")
        assertThat(download.getHeader("Content-Disposition")).startsWith("attachment")
        assertThat(download.getHeader("X-Content-Type-Options")).isEqualTo("nosniff")
        assertThat(download.getHeader("Cache-Control")).contains("no-store")

        // At rest: ciphertext under the active data key, bound to its row.
        val (stored, keyId) = adminJdbc.sql("SELECT content_encrypted, key_id FROM expense_receipt WHERE id = :id").param("id", UUID.fromString(receiptId))
            .query { rs, _ -> rs.getBytes(1) to rs.getString(2) }.single()
        assertThat(String(stored, Charsets.ISO_8859_1)).doesNotContain("receipt-0")
        assertThat(keyId).isEqualTo(encryptor.activeKeyId).isEqualTo(encryptor.keyIdOf(stored))
        assertThat(encryptor.decrypt(stored, ReceiptService.contentContext(UUID.fromString(receiptId)))).isEqualTo(bytes)

        assertThat(api.delete("${t.base}/expenses/$id/receipts/$receiptId", t.operator.accessToken).status).isEqualTo(204)
        assertThat(api.get("${t.base}/expenses/$id/receipts", t.operator.accessToken).body!!.size()).isZero()
    }

    @Test
    fun `receipts are refused when the type is wrong, duplicated, too many, not the author's, or the expense left draft`() {
        val t = team()
        val id = draft(t)
        val url = "${t.base}/expenses/$id/receipts"
        // The name says JPEG, the content is a Windows executable.
        val exe = byteArrayOf(0x4D, 0x5A, 0x90.toByte(), 0x00) + ByteArray(64)
        assertThat(api.upload(url, "photo.jpg", exe, emptyMap(), t.operator.accessToken).code).isEqualTo("UNSUPPORTED_FORMAT")
        assertThat(api.upload(url, "vide.jpg", ByteArray(0), emptyMap(), t.operator.accessToken).code).isEqualTo("EMPTY_FILE")
        val pdf = "%PDF-1.7\n%test\n".toByteArray()
        assertThat(api.upload(url, "facture.pdf", pdf, emptyMap(), t.operator.accessToken).status).isEqualTo(201)
        assertThat(api.upload(url, "facture-copie.pdf", pdf, emptyMap(), t.operator.accessToken).code).isEqualTo("DUPLICATE_RECEIPT")
        // Someone else, even an approver, cannot add evidence to another person's draft.
        assertThat(api.upload(url, "m.jpg", jpeg(1), emptyMap(), t.manager.accessToken).status).isEqualTo(403)
        assertThat(api.upload(url, "v.jpg", jpeg(2), emptyMap(), t.viewer.accessToken).status).isEqualTo(403)
        repeat(4) { assertThat(api.upload(url, "r$it.png", png(it), emptyMap(), t.operator.accessToken).status).isEqualTo(201) }
        assertThat(api.upload(url, "trop.jpg", jpeg(9), emptyMap(), t.operator.accessToken).code).isEqualTo("TOO_MANY_RECEIPTS")

        // Once submitted, the evidence the approver sees is frozen.
        assertThat(api.post("${t.base}/expenses/$id/submit", null, t.operator.accessToken).status).isEqualTo(200)
        val other = draft(t)
        val r = api.upload("${t.base}/expenses/$other/receipts", "a.jpg", jpeg(3), emptyMap(), t.operator.accessToken)
        val rid = r.text("id")
        assertThat(api.post("${t.base}/expenses/$other/submit", null, t.operator.accessToken).status).isEqualTo(200)
        assertThat(api.upload("${t.base}/expenses/$other/receipts", "b.jpg", jpeg(4), emptyMap(), t.operator.accessToken).code).isEqualTo("INVALID_EXPENSE_STATE")
        assertThat(api.delete("${t.base}/expenses/$other/receipts/$rid", t.operator.accessToken).code).isEqualTo("INVALID_EXPENSE_STATE")

        // Another organization does not see the expense at all.
        val outsider = api.orgWithAccounts()
        assertThat(api.get("/api/v1/organizations/${outsider.orgId}/expenses/$id/receipts", outsider.owner.accessToken).status).isEqualTo(404)
        assertThat(api.get("${t.base}/expenses/$id/receipts", outsider.owner.accessToken).status).isEqualTo(404)
    }

    private fun png(seed: Int) = byteArrayOf(0x89.toByte(), 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A) + "png-$seed-${UUID.randomUUID()}".toByteArray()

    @Test
    fun `receipts move to a new data key when the old one is retired`() {
        val t = team()
        val id = draft(t)
        val bytes = jpeg(5)
        val receiptId = UUID.fromString(api.upload("${t.base}/expenses/$id/receipts", "k.jpg", bytes, emptyMap(), t.operator.accessToken).text("id"))
        val old = encryptor.activeKeyId
        assertThat(rotation.inventory()[old]).isNotNull()
        adminJdbc.sql("UPDATE data_encryption_key SET created_at = now() - interval '2 years' WHERE id = :id").param("id", old).update()
        encryptor.prepareKeys()
        val fresh = encryptor.activeKeyId

        rotation.run()
        val keyId = adminJdbc.sql("SELECT key_id FROM expense_receipt WHERE id = :id").param("id", receiptId).query(String::class.java).single()
        assertThat(keyId).isEqualTo(fresh)
        val download = mvc.perform(
            org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("${t.base}/expenses/$id/receipts/$receiptId/content")
                .header("Authorization", "Bearer ${t.operator.accessToken}"),
        ).andReturn().response
        assertThat(download.contentAsByteArray).isEqualTo(bytes)
    }

    // --- Push notifications ----------------------------------------------------------------------

    @Test
    fun `approvers are notified of a submitted expense and the author of the decision, with generic texts only`() {
        val t = team()
        val operatorPhone = token("op")
        val managerPhone = token("mgr")
        val ownerPhone = token("own")
        val viewerPhone = token("view")
        assertThat(register(t.operator, operatorPhone).status).isEqualTo(200)
        assertThat(register(t.manager, managerPhone, "IOS").status).isEqualTo(200)
        assertThat(register(t.fx.owner, ownerPhone).status).isEqualTo(200)
        assertThat(register(t.viewer, viewerPhone).status).isEqualTo(200)

        val id = draft(t)
        assertThat(api.post("${t.base}/expenses/$id/submit", null, t.operator.accessToken).status).isEqualTo(200)
        outbox.drain()
        // Approvers (owner, finance manager) yes; the author and a viewer no.
        assertThat(push.sent.map { it.to }).containsExactlyInAnyOrder(managerPhone, ownerPhone)
        val msg = push.to(managerPhone).single()
        assertThat(msg.title).isEqualTo("Dépense à approuver")
        assertThat(msg.data).containsEntry("expenseId", id).containsEntry("organizationId", t.fx.orgId.toString()).containsEntry("kind", "EXPENSE_SUBMITTED")
        // Nothing from the expense itself travels through Expo, Google or Apple.
        assertThat(msg.title + msg.body + msg.data.values.joinToString()).doesNotContain("Taxi", "8500", "8 500", t.operator.email)

        push.sent.clear()
        assertThat(api.post("${t.base}/expenses/$id/approve", mapOf<String, Any>(), t.manager.accessToken).status).isEqualTo(200)
        outbox.drain()
        assertThat(push.sent.map { it.to }).containsExactly(operatorPhone)
        assertThat(push.sent.single().title).isEqualTo("Dépense approuvée")

        push.sent.clear()
        val second = draft(t)
        api.post("${t.base}/expenses/$second/submit", null, t.operator.accessToken)
        api.post("${t.base}/expenses/$second/reject", mapOf("reason" to "Justificatif manquant pour ce trajet"), t.manager.accessToken)
        outbox.drain()
        assertThat(push.to(operatorPhone).map { it.title }).containsExactly("Dépense refusée")
    }

    @Test
    fun `devices follow their session, can be unregistered, and stale tokens are forgotten`() {
        val t = team()
        val phone = token("mgr")
        assertThat(register(t.manager, "not-a-token").code).isEqualTo("INVALID_PUSH_TOKEN")
        assertThat(api.put("/api/v1/me/push-devices", mapOf("token" to phone), t.manager.accessToken).status).isIn(400, 422)
        assertThat(register(t.manager, phone).status).isEqualTo(200)
        assertThat(register(t.manager, phone, "IOS").status).`as`("re-registering is an update").isEqualTo(200)
        assertThat(adminJdbc.sql("SELECT platform FROM push_device WHERE token = :t").param("t", phone).query(String::class.java).list()).containsExactly("IOS")

        // Expo says the app was uninstalled: the token is dropped.
        push.unregistered += phone
        api.post("${t.base}/expenses/${draft(t)}/submit", null, t.operator.accessToken)
        outbox.drain()
        assertThat(adminJdbc.sql("SELECT count(*) FROM push_device WHERE token = :t").param("t", phone).query(Long::class.java).single()).isZero()

        // Unregistering is idempotent and limited to one's own devices.
        val second = token("mgr2")
        register(t.manager, second)
        assertThat(api.post("/api/v1/me/push-devices/unregister", mapOf("token" to second), t.viewer.accessToken).status).isEqualTo(204)
        assertThat(adminJdbc.sql("SELECT count(*) FROM push_device WHERE token = :t").param("t", second).query(Long::class.java).single()).isEqualTo(1)
        assertThat(api.post("/api/v1/me/push-devices/unregister", mapOf("token" to second), t.manager.accessToken).status).isEqualTo(204)
        assertThat(adminJdbc.sql("SELECT count(*) FROM push_device WHERE token = :t").param("t", second).query(Long::class.java).single()).isZero()

        // A device registered by a session that ends receives nothing, appears in the data export until then, and is purged.
        val third = token("mgr3")
        register(t.manager, third)
        val export = api.get("/api/v1/me/data-export", t.manager.accessToken)
        assertThat(export.status).isEqualTo(200)
        assertThat(export.json("pushDevices").size()).isEqualTo(1)
        assertThat(export.raw).doesNotContain(third)
        assertThat(api.post("/api/v1/auth/logout", null, t.manager.accessToken).status).isEqualTo(204)
        push.sent.clear()
        api.post("${t.base}/expenses/${draft(t)}/submit", null, t.operator.accessToken)
        outbox.drain()
        assertThat(push.to(third)).isEmpty()
        retention.purge()
        assertThat(adminJdbc.sql("SELECT count(*) FROM push_device WHERE token = :t").param("t", third).query(Long::class.java).single()).isZero()
    }
}
