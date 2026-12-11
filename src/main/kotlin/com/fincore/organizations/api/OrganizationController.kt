package com.fincore.organizations.api

import com.fincore.audit.application.AuditQueryService
import com.fincore.audit.application.AuditEventView
import com.fincore.authorization.Role
import com.fincore.organizations.application.InvitationCreated
import com.fincore.organizations.application.InvitationView
import com.fincore.organizations.application.MemberView
import com.fincore.organizations.application.MembershipService
import com.fincore.organizations.application.OrganizationData
import com.fincore.organizations.application.OrganizationPatch
import com.fincore.organizations.application.OrganizationService
import com.fincore.organizations.application.OrganizationView
import com.fincore.organizations.application.SecurityPolicyView
import com.fincore.shared.paging.PageRequest
import com.fincore.shared.paging.PageResponse
import com.fincore.shared.domain.ValidationException
import io.swagger.v3.oas.annotations.tags.Tag
import jakarta.validation.Valid
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Size
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PatchMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

data class CreateOrganizationRequest(
    @field:NotBlank @field:Size(max = 200) val legalName: String,
    @field:Size(max = 200) val tradeName: String? = null,
    @field:Size(max = 60) val rccm: String? = null,
    @field:Size(max = 60) val taxId: String? = null,
    @field:NotBlank @field:Size(min = 2, max = 2) val country: String,
    @field:Size(max = 500) val address: String? = null,
    @field:Size(max = 100) val sector: String? = null,
    @field:Size(max = 20) val phone: String? = null,
    @field:Size(max = 254) val email: String? = null,
    @field:Size(max = 200) val legalRepresentative: String? = null,
    @field:Size(min = 3, max = 3) val defaultCurrency: String? = null,
    @field:Size(max = 60) val timezone: String? = null,
    @field:Size(max = 10) val locale: String? = null,
)

data class InviteRequest(@field:NotBlank @field:Size(max = 254) val email: String, @field:NotNull val role: Role?)
data class ChangeRoleRequest(@field:NotNull val role: Role?)
data class AcceptInvitationRequest(@field:NotBlank @field:Size(max = 256) val token: String)
data class AcceptedInvitation(val organizationId: UUID)

data class SecurityPolicyRequest(@field:jakarta.validation.constraints.NotNull val requireMfa: Boolean?)

@RestController
@RequestMapping("/api/v1/organizations")
@Tag(name = "Organizations")
class OrganizationController(
    private val orgs: OrganizationService,
    private val members: MembershipService,
    private val auditQuery: AuditQueryService,
) {
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    fun create(@Valid @RequestBody b: CreateOrganizationRequest): OrganizationView = orgs.create(
        OrganizationData(b.legalName, b.tradeName, b.rccm, b.taxId, b.country.uppercase(), b.address, b.sector, b.phone, b.email,
            b.legalRepresentative, b.defaultCurrency ?: "XOF", b.timezone ?: "Africa/Lome", b.locale ?: "fr-TG"),
    )

    @GetMapping
    fun list(): List<OrganizationView> = orgs.listMine()

    @GetMapping("/{id}")
    fun get(@PathVariable id: UUID): ResponseEntity<OrganizationView> {
        val view = orgs.get(id)
        return ResponseEntity.ok().eTag("\"${view.version}\"").body(view)
    }

    /** Requires If-Match with the version (ETag) previously read: lost updates are rejected with 409/412. */
    @PatchMapping("/{id}")
    fun update(@PathVariable id: UUID, @RequestHeader("If-Match") ifMatch: String, @RequestBody patch: OrganizationPatch): ResponseEntity<OrganizationView> {
        val version = ifMatch.trim().removePrefix("W/").trim('"').toLongOrNull()
            ?: throw ValidationException("If-Match must contain the organization version", code = "INVALID_IF_MATCH")
        val view = orgs.update(id, version, patch.copy(country = patch.country?.uppercase()))
        return ResponseEntity.ok().eTag("\"${view.version}\"").body(view)
    }

    @GetMapping("/{id}/security")
    fun securityPolicy(@PathVariable id: UUID): SecurityPolicyView = orgs.getSecurityPolicy(id)

    /** Owners and administrators only. Requiring two-factor authentication needs it on the caller's own session first. */
    @PutMapping("/{id}/security")
    fun setSecurityPolicy(@PathVariable id: UUID, @Valid @RequestBody b: SecurityPolicyRequest): SecurityPolicyView =
        orgs.setSecurityPolicy(id, b.requireMfa!!)

    @GetMapping("/{id}/history")
    fun history(@PathVariable id: UUID, @RequestParam page: Int?, @RequestParam size: Int?): PageResponse<AuditEventView> =
        auditQuery.objectHistory(id, "organization", id.toString(), PageRequest.of(page, size))

    @GetMapping("/{id}/members")
    fun members(@PathVariable id: UUID, @RequestParam(defaultValue = "false") includeRevoked: Boolean): List<MemberView> =
        members.list(id, includeRevoked)

    /** Adding a member always goes through an emailed invitation that the person must accept. */
    @PostMapping("/{id}/members")
    @ResponseStatus(HttpStatus.ACCEPTED)
    fun invite(@PathVariable id: UUID, @Valid @RequestBody b: InviteRequest): InvitationCreated = members.invite(id, b.email, b.role!!)

    @PutMapping("/{id}/members/{userId}/role")
    fun changeRole(@PathVariable id: UUID, @PathVariable userId: UUID, @Valid @RequestBody b: ChangeRoleRequest): ResponseEntity<Void> {
        members.changeRole(id, userId, b.role!!)
        return ResponseEntity.noContent().build()
    }

    @DeleteMapping("/{id}/members/{userId}")
    fun revoke(@PathVariable id: UUID, @PathVariable userId: UUID): ResponseEntity<Void> {
        members.revoke(id, userId)
        return ResponseEntity.noContent().build()
    }

    @GetMapping("/{id}/invitations")
    fun invitations(@PathVariable id: UUID): List<InvitationView> = members.listInvitations(id)

    @DeleteMapping("/{id}/invitations/{invitationId}")
    fun revokeInvitation(@PathVariable id: UUID, @PathVariable invitationId: UUID): ResponseEntity<Void> {
        members.revokeInvitation(id, invitationId)
        return ResponseEntity.noContent().build()
    }
}

@RestController
@RequestMapping("/api/v1/invitations")
@Tag(name = "Organizations")
class InvitationController(private val members: MembershipService) {
    @PostMapping("/accept")
    fun accept(@Valid @RequestBody b: AcceptInvitationRequest) = AcceptedInvitation(members.accept(b.token))
}
