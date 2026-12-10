package com.fincore.privacy.api

import com.fincore.privacy.application.ClosureResult
import com.fincore.privacy.application.PersonalDataExport
import com.fincore.privacy.application.PrivacyService
import com.fincore.shared.domain.ValidationException
import com.fincore.shared.security.CurrentUser
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.tags.Tag
import jakarta.servlet.http.HttpServletRequest
import jakarta.validation.Valid
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Size
import org.springframework.http.HttpHeaders
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

data class CloseAccountRequest(
    @field:NotBlank @field:Size(max = 128) val password: String,
    @field:Size(max = 10) val code: String? = null,
    /** Must be exactly "FERMER MON COMPTE" (the former "CLOSE MY ACCOUNT" is still accepted): closure is irreversible. */
    @field:NotBlank @field:Size(max = 40) val confirmation: String,
)

@RestController
@RequestMapping("/api/v1/me")
@Tag(name = "Privacy")
class PrivacyController(private val privacy: PrivacyService) {
    @GetMapping("/data-export")
    @Operation(summary = "Export the personal data held about the caller (JSON); requires a user session, not an API key")
    fun export(): ResponseEntity<PersonalDataExport> = ResponseEntity.ok()
        .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"personal-data.json\"")
        .header(HttpHeaders.CACHE_CONTROL, "no-store")
        .body(privacy.export(CurrentUser.get().userId))

    @PostMapping("/close")
    @Operation(summary = "Close the caller's account irreversibly: memberships end, API keys are revoked, personal data is anonymised")
    fun close(@Valid @RequestBody body: CloseAccountRequest, req: HttpServletRequest): ClosureResult {
        if (body.confirmation != CONFIRMATION && body.confirmation != LEGACY_CONFIRMATION) {
            throw ValidationException("Type \"$CONFIRMATION\" to confirm", code = "CONFIRMATION_REQUIRED")
        }
        return privacy.close(CurrentUser.get().userId, body.password, body.code, com.fincore.shared.security.ClientInfo.from(req).ip)
    }

    companion object {
        const val CONFIRMATION = "FERMER MON COMPTE"
        /** Phrase of API v1 before V2; kept so existing clients do not break. Deprecated. */
        const val LEGACY_CONFIRMATION = "CLOSE MY ACCOUNT"
    }
}
