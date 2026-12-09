package com.fincore.identity.api

import com.fincore.identity.application.AuthService
import com.fincore.identity.application.LoginResult
import com.fincore.identity.application.MfaService
import com.fincore.identity.application.RegistrationCommand
import com.fincore.identity.application.SessionService
import com.fincore.identity.application.SessionView
import com.fincore.identity.application.TokenPair
import com.fincore.identity.application.TotpEnrollment
import com.fincore.identity.application.UserProfile
import com.fincore.shared.security.ClientInfo
import com.fincore.shared.security.CurrentUser
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.tags.Tag
import jakarta.servlet.http.HttpServletRequest
import jakarta.validation.Valid
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Size
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController
import java.time.Instant
import java.util.UUID

data class RegisterRequest(
    @field:NotBlank @field:Size(max = 254) val email: String,
    @field:NotBlank @field:Size(max = 128) val password: String,
    @field:NotBlank @field:Size(max = 100) val firstName: String,
    @field:NotBlank @field:Size(max = 100) val lastName: String,
    @field:Size(max = 20) val phone: String? = null,
)

data class LoginRequest(@field:NotBlank @field:Size(max = 254) val email: String, @field:NotBlank @field:Size(max = 128) val password: String)
data class RefreshRequest(@field:NotBlank @field:Size(max = 256) val refreshToken: String)
data class MfaVerifyRequest(
    @field:NotBlank @field:Size(max = 256) val mfaToken: String,
    @field:Size(max = 10) val code: String? = null,
    @field:Size(max = 20) val recoveryCode: String? = null,
)
data class TokenRequest(@field:NotBlank @field:Size(max = 256) val token: String)
data class EmailRequest(@field:NotBlank @field:Size(max = 254) val email: String)
data class ResetConfirmRequest(@field:NotBlank @field:Size(max = 256) val token: String, @field:NotBlank @field:Size(max = 128) val newPassword: String)
data class ChangePasswordRequest(@field:NotBlank @field:Size(max = 128) val currentPassword: String, @field:NotBlank @field:Size(max = 128) val newPassword: String)
data class CodeRequest(@field:NotBlank @field:Size(max = 10) val code: String)
data class DisableMfaRequest(@field:NotBlank @field:Size(max = 128) val password: String, @field:NotBlank @field:Size(max = 10) val code: String)

data class TokenResponse(
    val status: String,
    val accessToken: String? = null,
    val refreshToken: String? = null,
    val tokenType: String? = null,
    val expiresIn: Long? = null,
    val sessionId: UUID? = null,
    val mfaToken: String? = null,
    val mfaTokenExpiresAt: Instant? = null,
) {
    companion object {
        fun of(p: TokenPair) = TokenResponse("AUTHENTICATED", p.accessToken, p.refreshToken, "Bearer",
            (p.accessTokenExpiresAt.epochSecond - Instant.now().epochSecond).coerceAtLeast(0), p.sessionId)
    }
}

data class AcceptedResponse(val message: String)
data class RecoveryCodesResponse(val recoveryCodes: List<String>)

@RestController
@RequestMapping("/api/v1/auth")
@Tag(name = "Authentication")
class AuthController(private val auth: AuthService, private val sessions: SessionService, private val mfa: MfaService) {

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.ACCEPTED)
    @Operation(summary = "Register. The response is identical whether or not the email is already registered.")
    fun register(@Valid @RequestBody body: RegisterRequest, req: HttpServletRequest): AcceptedResponse {
        auth.register(RegistrationCommand(body.email, body.password, body.firstName, body.lastName, body.phone), ClientInfo.from(req))
        return AcceptedResponse("If this address can be used, a verification email has been sent.")
    }

    @PostMapping("/email/verify")
    fun verifyEmail(@Valid @RequestBody body: TokenRequest): AcceptedResponse {
        auth.verifyEmail(body.token)
        return AcceptedResponse("Email address verified.")
    }

    @PostMapping("/email/verify/resend")
    @ResponseStatus(HttpStatus.ACCEPTED)
    fun resend(@Valid @RequestBody body: EmailRequest, req: HttpServletRequest): AcceptedResponse {
        auth.resendVerification(body.email, ClientInfo.from(req))
        return AcceptedResponse("If a pending account exists for this address, a new verification email has been sent.")
    }

    @PostMapping("/login")
    fun login(@Valid @RequestBody body: LoginRequest, req: HttpServletRequest): TokenResponse =
        when (val r = auth.login(body.email, body.password, ClientInfo.from(req))) {
            is LoginResult.Authenticated -> TokenResponse.of(r.tokens)
            is LoginResult.MfaRequired -> TokenResponse("MFA_REQUIRED", mfaToken = r.mfaToken, mfaTokenExpiresAt = r.expiresAt)
        }

    @PostMapping("/mfa/verify")
    fun verifyMfa(@Valid @RequestBody body: MfaVerifyRequest, req: HttpServletRequest): TokenResponse =
        TokenResponse.of(auth.verifyMfa(body.mfaToken, body.code, body.recoveryCode, ClientInfo.from(req)))

    @PostMapping("/refresh")
    fun refresh(@Valid @RequestBody body: RefreshRequest, req: HttpServletRequest): TokenResponse =
        TokenResponse.of(sessions.refresh(body.refreshToken, ClientInfo.from(req)))

    @PostMapping("/logout")
    fun logout(req: HttpServletRequest): ResponseEntity<Void> {
        val u = CurrentUser.get()
        auth.logout(u.userId, u.sessionId, ClientInfo.from(req))
        return ResponseEntity.noContent().build()
    }

    @PostMapping("/password/reset")
    @ResponseStatus(HttpStatus.ACCEPTED)
    fun requestReset(@Valid @RequestBody body: EmailRequest, req: HttpServletRequest): AcceptedResponse {
        auth.requestPasswordReset(body.email, ClientInfo.from(req))
        return AcceptedResponse("If an account exists for this address, a reset email has been sent.")
    }

    @PostMapping("/password/reset/confirm")
    fun confirmReset(@Valid @RequestBody body: ResetConfirmRequest, req: HttpServletRequest): AcceptedResponse {
        auth.confirmPasswordReset(body.token, body.newPassword, ClientInfo.from(req))
        return AcceptedResponse("Password updated. All sessions were signed out.")
    }

    @PostMapping("/password/change")
    fun changePassword(@Valid @RequestBody body: ChangePasswordRequest, req: HttpServletRequest): AcceptedResponse {
        val u = CurrentUser.get()
        auth.changePassword(u.userId, u.sessionId, body.currentPassword, body.newPassword, ClientInfo.from(req))
        return AcceptedResponse("Password updated. Other sessions were signed out.")
    }

    @GetMapping("/sessions")
    fun listSessions(): List<SessionView> {
        val u = CurrentUser.get()
        return sessions.listSessions(u.userId, u.sessionId)
    }

    @DeleteMapping("/sessions/{id}")
    fun revokeSession(@PathVariable id: UUID, req: HttpServletRequest): ResponseEntity<Void> {
        sessions.revokeSession(CurrentUser.get().userId, id, "USER_REVOKED", ClientInfo.from(req))
        return ResponseEntity.noContent().build()
    }

    @PostMapping("/mfa/totp/enroll")
    fun enrollTotp(): TotpEnrollment = mfa.enroll(CurrentUser.get().userId)

    @PostMapping("/mfa/totp/activate")
    fun activateTotp(@Valid @RequestBody body: CodeRequest, req: HttpServletRequest): RecoveryCodesResponse {
        val u = CurrentUser.get()
        return RecoveryCodesResponse(mfa.activate(u.userId, u.sessionId, body.code, ClientInfo.from(req)))
    }

    @PostMapping("/mfa/totp/disable")
    fun disableTotp(@Valid @RequestBody body: DisableMfaRequest, req: HttpServletRequest): ResponseEntity<Void> {
        mfa.disable(CurrentUser.get().userId, body.password, body.code, ClientInfo.from(req))
        return ResponseEntity.noContent().build()
    }

    @PostMapping("/mfa/recovery-codes")
    fun regenerateCodes(@Valid @RequestBody body: CodeRequest, req: HttpServletRequest): RecoveryCodesResponse =
        RecoveryCodesResponse(mfa.regenerateRecoveryCodes(CurrentUser.get().userId, body.code, ClientInfo.from(req)))
}

@RestController
@RequestMapping("/api/v1/me")
@Tag(name = "Authentication")
class MeController(private val auth: AuthService) {
    @GetMapping
    fun me(): UserProfile = auth.profile(CurrentUser.get().userId)

    /** Replaces the name and phone; an absent or blank phone removes it. The email address is not editable here. */
    @PutMapping
    fun update(@Valid @RequestBody body: UpdateProfileRequest, req: HttpServletRequest): UserProfile =
        auth.updateProfile(CurrentUser.get().userId, body.firstName, body.lastName, body.phone, ClientInfo.from(req))
}

data class UpdateProfileRequest(
    @field:NotBlank @field:Size(max = 100) val firstName: String,
    @field:NotBlank @field:Size(max = 100) val lastName: String,
    @field:Size(max = 20) val phone: String? = null,
)
