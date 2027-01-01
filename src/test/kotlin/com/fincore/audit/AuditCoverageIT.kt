package com.fincore.audit

import com.fincore.identity.domain.Base32
import com.fincore.identity.domain.Totp
import com.fincore.support.AuditCoverageRecorder
import com.fincore.support.IntegrationTest
import com.fincore.support.importCsv
import com.fincore.support.items
import com.fincore.support.orgWithAccounts
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Assumptions.assumeTrue
import org.junit.jupiter.api.MethodOrderer
import org.junit.jupiter.api.Order
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestMethodOrder
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping
import java.time.Instant

/**
 * Audit coverage (Phase 7). Every state-changing endpoint is declared below with the audit actions it must emit.
 *
 *  1. Static: the declaration matches the endpoints the application actually exposes (a new endpoint fails the
 *     build until someone decides what it audits).
 *  2. Dynamic: every successful call made by the whole integration suite (recorded by [AuditCoverageRecorder]) left
 *     at least one declared action under its request id; and every endpoint was exercised at least once, so the
 *     check is never vacuous. This class runs last (ClassOrderer, see junit-platform.properties).
 */
@Order(Int.MAX_VALUE)
@TestMethodOrder(MethodOrderer.OrderAnnotation::class)
class AuditCoverageIT : IntegrationTest() {
    @Autowired @Qualifier("requestMappingHandlerMapping") lateinit var mapping: RequestMappingHandlerMapping

    /**
     * ALWAYS: every successful call audits. WHEN_EFFECTIVE: an accepted request may do nothing (anti-enumeration).
     * NONE: deliberately not audited; the reason is written next to the declaration.
     */
    enum class Mode { ALWAYS, WHEN_EFFECTIVE, NONE }
    data class Policy(val actions: Set<String>, val mode: Mode = Mode.ALWAYS)

    private fun always(vararg a: String) = Policy(a.toSet())
    private fun whenEffective(vararg a: String) = Policy(a.toSet(), Mode.WHEN_EFFECTIVE)

    private val policy: Map<String, Policy> = mapOf(
        "UsageMeasurementController.chooseUsageMeasurement" to whenEffective("usage_measurement.granted", "usage_measurement.refused"),
        "GuidanceController.dismissFirstSteps" to whenEffective("first_steps.dismissed"),
        "GuidanceController.completeMonthReview" to always("month_review.completed"),
        "GuidanceController.reopenMonthReview" to always("month_review.reopened"),
        "GuidanceController.rateInsight" to always("insight.rated"),
        "NotificationController.chooseNotificationPreference" to always("notification.preference.updated"),
        // Reading one's own reminder changes no business data; a permanent trace of it would be behaviour tracking (ADR-0026).
        "NotificationController.readNotification" to Policy(emptySet(), Mode.NONE),
        "AuthController.register" to always("auth.user.registered", "auth.user.registration_duplicate"),
        "AuthController.verifyEmail" to always("auth.email.verified"),
        "AuthController.resend" to whenEffective("auth.email.verification_resent"),
        "AuthController.login" to always("auth.login.succeeded", "auth.login.mfa_required"),
        "AuthController.verifyMfa" to always("auth.login.succeeded"),
        "AuthController.refresh" to always("auth.token.refreshed"),
        "AuthController.logout" to always("auth.session.revoked"),
        "AuthController.revokeSession" to always("auth.session.revoked"),
        "AuthController.requestReset" to whenEffective("auth.password.reset_requested"),
        "AuthController.confirmReset" to always("auth.password.reset_completed"),
        "AuthController.changePassword" to always("auth.password.changed"),
        "AuthController.enrollTotp" to always("auth.mfa.enrollment_started"),
        "AuthController.activateTotp" to always("auth.mfa.enabled"),
        "AuthController.disableTotp" to always("auth.mfa.disabled"),
        "AuthController.regenerateCodes" to always("auth.mfa.recovery_codes_regenerated"),
        "MeController.update" to whenEffective("auth.profile.updated"),
        "PrivacyController.close" to always("user.account_closed"),
        "OrganizationController.create" to always("organization.created"),
        "OrganizationController.update" to always("organization.updated"),
        // Idempotent PUT: setting the policy to its current value records nothing.
        "OrganizationController.setSecurityPolicy" to whenEffective("organization.security_policy.updated"),
        "OrganizationController.invite" to always("organization.invitation.created"),
        "OrganizationController.changeRole" to always("organization.member.role_changed"),
        "OrganizationController.revoke" to always("organization.member.revoked", "organization.member.left"),
        "OrganizationController.revokeInvitation" to always("organization.invitation.revoked"),
        "InvitationController.accept" to always("organization.member.joined"),
        "FinancialDataController.createSource" to always("financial_source.created"),
        // A no-op update (same values) changes nothing and audits nothing.
        "FinancialDataController.updateSource" to whenEffective("financial_source.renamed"),
        "FinancialDataController.archiveSource" to always("financial_source.archived"),
        "FinancialDataController.restoreSource" to always("financial_source.restored"),
        "FinancialDataController.updateAccount" to whenEffective("financial_account.updated"),
        "FinancialDataController.archiveAccount" to always("financial_account.archived"),
        "FinancialDataController.restoreAccount" to always("financial_account.restored"),
        "FinancialDataController.createAccount" to always("financial_account.created"),
        "ImportController.create" to always("import.created"),
        "ImportController.retry" to always("import.retried"),
        "TransactionController.createCategory" to always("category.created"),
        "TransactionController.updateCategory" to whenEffective("category.updated"),
        "TransactionController.archiveCategory" to always("category.archived"),
        "TransactionController.restoreCategory" to always("category.restored"),
        "TransactionController.categorize" to always("transaction.annotated"),
        "TransactionController.reference" to always("transaction.annotated"),
        "TransactionController.comment" to always("transaction.commented"),
        "ReconciliationController.automatic" to always("reconciliation.run.completed"),
        "ReconciliationController.manual" to always("reconciliation.match.proposed"),
        "ReconciliationController.approve" to always("reconciliation.match.approved"),
        "ReconciliationController.reject" to always("reconciliation.match.rejected"),
        "ReconciliationController.reverse" to always("reconciliation.match.reversed"),
        "ReconciliationController.resolve" to always("reconciliation.exception.resolved"),
        "BusinessFinanceController.createSupplier" to always("supplier.created"),
        "BusinessFinanceController.updateSupplier" to always("supplier.updated"),
        "BusinessFinanceController.archiveSupplier" to always("supplier.archived"),
        "BusinessFinanceController.createExpense" to always("expense.created"),
        "BusinessFinanceController.updateExpense" to always("expense.updated"),
        "BusinessFinanceController.submit" to always("expense.submitted"),
        "BusinessFinanceController.approve" to always("expense.approved"),
        "BusinessFinanceController.reject" to always("expense.rejected"),
        "BusinessFinanceController.cancel" to always("expense.cancelled"),
        "BusinessFinanceController.recordPayment" to always("expense.payment_recorded"),
        "ReceiptController.addReceipt" to always("expense.receipt.added"),
        "ReceiptController.removeReceipt" to always("expense.receipt.removed"),
        "PushDeviceController.registerDevice" to always("push.device.registered"),
        "PushDeviceController.unregisterDevice" to whenEffective("push.device.unregistered"),
        "SupportController.createSupportRequest" to always("support.request.created"),
        "BusinessFinanceController.createBudget" to always("budget.created"),
        "BusinessFinanceController.archiveBudget" to always("budget.archived"),
        "BusinessFinanceController.updateBudget" to whenEffective("budget.updated"),
        "DeveloperController.createKey" to always("api_key.created"),
        "DeveloperController.revokeKey" to always("api_key.revoked"),
        "DeveloperController.createWebhook" to always("webhook.created"),
        "DeveloperController.updateWebhook" to always("webhook.updated"),
        "DeveloperController.deleteWebhook" to always("webhook.deleted"),
        "DeveloperController.rotate" to always("webhook.secret_rotated"),
        "DeveloperController.ping" to always("webhook.pinged"),
        "DeveloperController.redeliver" to always("webhook.redelivered"),
        // Opening is idempotent: only the first call creates the space.
        "PersonalController.open" to whenEffective("personal_space.created"),
        "PersonalController.record" to always("transaction.recorded"),
        "PersonalController.edit" to whenEffective("transaction.edited"),
        "PersonalController.exclude" to always("transaction.excluded"),
        "PersonalController.include" to always("transaction.included"),
        "PersonalController.correct" to always("transaction.corrected"),
        "PersonalController.cancel" to always("transaction.cancelled"),
        "PersonalController.cancelTransfer" to always("transfer.cancelled"),
        "PersonalController.replaceTransfer" to always("transfer.replaced"),
        "PersonalController.createTransfer" to always("transfer.created"),
        "PersonalController.linkTransfer" to always("transfer.linked"),
        "PersonalController.unlinkTransfer" to always("transfer.unlinked"),
        "PersonalController.declareBalance" to always("balance.declared"),
        "PersonalController.withdrawDeclaration" to always("balance.withdrawn"),
    )

    // ---- Journeys for endpoints no functional test drives to success. They only exercise; checks happen below. ----

    @Test @Order(1)
    fun `exercise account security endpoints`() {
        val pending = api.uniqueEmail()
        check(api.register(pending).status == 202)
        check(api.post("/api/v1/auth/email/verify/resend", mapOf("email" to pending)).status == 202)

        val s = api.signUp()
        val enroll = api.post("/api/v1/auth/mfa/totp/enroll", null, s.accessToken)
        check(enroll.status == 200) { enroll.raw }
        val secret = Base32.decode(enroll.text("secret"))
        fun code(): String {
            // Each step is accepted once (replay protection); reset it so the three calls below can use the current step.
            jdbc.sql("UPDATE mfa_totp_factor SET last_used_step = 0 WHERE user_id = :u").param("u", s.userId).update()
            return Totp.code(secret, Totp.step(Instant.now().epochSecond))
        }
        check(api.post("/api/v1/auth/mfa/totp/activate", mapOf("code" to code()), s.accessToken).status == 200)
        val regen = api.post("/api/v1/auth/mfa/recovery-codes", mapOf("code" to code()), s.accessToken)
        check(regen.status == 200) { regen.raw }
        val disable = api.post("/api/v1/auth/mfa/totp/disable", mapOf("password" to s.password, "code" to code()), s.accessToken)
        check(disable.status == 204) { disable.raw }
        val change = api.post("/api/v1/auth/password/change", mapOf("currentPassword" to s.password, "newPassword" to "Another-Horse-Battery-77"), s.accessToken)
        check(change.status in 200..299) { change.raw }
    }

    @Test @Order(2)
    fun `exercise organization, import, transaction and reconciliation endpoints`() {
        val fx = api.orgWithAccounts()
        val t = fx.owner.accessToken
        val base = "/api/v1/organizations/${fx.orgId}"

        check(api.post("$base/members", mapOf("email" to api.uniqueEmail("invitee"), "role" to "VIEWER"), t).status == 202)
        val invitation = api.get("$base/invitations", t).body!!.items().first().get("id").asString()
        val revoked = api.delete("$base/invitations/$invitation", t)
        check(revoked.status == 204) { revoked.raw }

        val csv = "Date;Libelle;Montant;Reference\n05/11/2026;Frais divers;-1 500;FD-1"
        check(api.importCsv(fx, fx.bankAccountId, csv).status == 202)
        outbox.drain()
        val job = api.get("$base/imports", t).json("items.0.id").asString()
        jdbc.sql("UPDATE import_job SET status = 'FAILED', failure_reason = 'simulated', total_rows = NULL, accepted_rows = NULL, duplicate_rows = NULL, rejected_rows = NULL WHERE id = CAST(:id AS uuid)")
            .param("id", job).update()
        val retry = api.post("$base/imports/$job/retry", null, t)
        check(retry.status == 200) { retry.raw }
        outbox.drain()

        val tx = api.get("$base/transactions", t).json("items.0")
        val ref = api.patch("$base/transactions/${tx.get("id").asString()}/reference",
            mapOf("internalReference" to "PC-2026-001", "reason" to "Piece comptable", "version" to tx.get("version").asLong()), t)
        check(ref.status == 200) { ref.raw }

        val run = api.post("$base/reconciliation/automatic",
            mapOf("statementAccountId" to fx.bankAccountId, "bookAccountId" to fx.booksAccountId, "from" to "2026-11-01", "to" to "2026-11-30"), t)
        check(run.status == 200) { run.raw }
        val exception = api.get("$base/reconciliation/exceptions?status=OPEN", t).json("items.0.id").asString()
        val resolve = api.post("$base/reconciliation/exceptions/$exception/resolve", mapOf("note" to "Frais bancaires justifies"), t)
        check(resolve.status == 200) { resolve.raw }
    }

    // ---- Checks ----

    @Test @Order(10)
    fun `every state-changing endpoint has a declared audit policy`() {
        val exposed = mapping.handlerMethods.filter { (info, _) ->
            info.methodsCondition.methods.any { it.name in setOf("POST", "PUT", "PATCH", "DELETE") }
        }.values.map { AuditCoverageRecorder.handlerKey(it) }.toSet()

        assertThat(exposed - policy.keys).describedAs("endpoints without an audit policy").isEmpty()
        assertThat(policy.keys - exposed).describedAs("policies for endpoints that no longer exist").isEmpty()
    }

    @Test @Order(11)
    fun `every successful state-changing call left its audit event`() {
        val calls = AuditCoverageRecorder.calls.filter { it.status in 200..299 && !it.replayed }
        assumeTrue(calls.size > 300, "needs the whole integration suite in this JVM (recorded ${calls.size} calls)")

        val violations = calls.mapNotNull { c ->
            val p = policy[c.handler] ?: return@mapNotNull "${c.handler}: no policy"
            when {
                c.requestId == null -> "${c.method} ${c.pattern}: no request id"
                p.mode == Mode.ALWAYS && c.auditActions.none { it in p.actions } ->
                    "${c.method} ${c.pattern} -> ${c.status}: expected one of ${p.actions}, found ${c.auditActions}"
                else -> null
            }
        }.distinct()
        assertThat(violations).describedAs("successful calls without the expected audit event").isEmpty()

        val exercised = calls.groupBy { it.handler }
        val notExercised = policy.keys.filter { exercised[it].isNullOrEmpty() }
        assertThat(notExercised).describedAs("endpoints never called successfully (coverage would be vacuous)").isEmpty()
        val neverAudited = policy.filter { (h, p) -> p.mode != Mode.NONE && exercised[h].orEmpty().none { c -> c.auditActions.any { it in p.actions } } }.keys
        assertThat(neverAudited).describedAs("endpoints whose declared action was never observed").isEmpty()
    }
}
