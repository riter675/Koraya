package com.fincore.developer.api

import com.fincore.authorization.Permission
import com.fincore.developer.application.ApiKeyInput
import com.fincore.developer.application.ApiKeyService
import com.fincore.developer.application.ApiKeyView
import com.fincore.developer.application.CreatedApiKey
import com.fincore.developer.application.CreatedWebhook
import com.fincore.developer.application.DeliveryView
import com.fincore.developer.application.RotatedSecret
import com.fincore.developer.application.WebhookInput
import com.fincore.developer.application.WebhookPatch
import com.fincore.developer.application.WebhookService
import com.fincore.developer.application.WebhookView
import com.fincore.developer.domain.WebhookEvents
import com.fincore.shared.domain.ValidationException
import com.fincore.shared.paging.PageRequest
import com.fincore.shared.paging.PageResponse
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.tags.Tag
import jakarta.validation.Valid
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotEmpty
import jakarta.validation.constraints.Size
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PatchMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

data class ApiKeyRequest(
    @field:NotBlank @field:Size(max = 100) val name: String,
    @field:NotEmpty @field:Size(max = 60) val scopes: List<String>,
    val expiresInDays: Int? = null,
    val rateLimitPerMinute: Int? = null,
)

data class WebhookRequest(
    @field:NotBlank @field:Size(max = 2048) val url: String,
    @field:Size(max = 200) val description: String? = null,
    @field:NotEmpty @field:Size(max = 20) val eventTypes: List<String>,
)

data class WebhookPatchRequest(
    @field:Size(max = 2048) val url: String? = null,
    @field:Size(max = 200) val description: String? = null,
    @field:Size(max = 20) val eventTypes: List<String>? = null,
    val status: String? = null,
)

data class EventCatalog(val apiVersion: String, val eventTypes: List<String>, val scopes: List<String>)

private fun version(ifMatch: String): Long = ifMatch.trim().removePrefix("W/").trim('"').toLongOrNull()
    ?: throw ValidationException("If-Match must contain the resource version", code = "INVALID_IF_MATCH")

@RestController
@Tag(name = "Developer platform", description = "API keys and signed webhooks. Managing them requires a user session (Owner or Administrator).")
class DeveloperController(private val keys: ApiKeyService, private val webhooks: WebhookService) {

    @GetMapping("/api/v1/developer/catalog")
    @Operation(summary = "Subscribable webhook event types and the permissions an API key may carry")
    fun catalog() = EventCatalog(WebhookEvents.API_VERSION, WebhookEvents.SUBSCRIBABLE.toList(),
        Permission.entries.filter { it.machineAllowed }.map { it.name })

    // ---------------- API keys ----------------

    @PostMapping("/api/v1/organizations/{orgId}/api-keys")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Create an API key. The secret is returned once and never again.")
    fun createKey(@PathVariable orgId: UUID, @Valid @RequestBody b: ApiKeyRequest): CreatedApiKey =
        keys.create(orgId, ApiKeyInput(b.name, b.scopes, b.expiresInDays, b.rateLimitPerMinute))

    @GetMapping("/api/v1/organizations/{orgId}/api-keys")
    fun listKeys(@PathVariable orgId: UUID): List<ApiKeyView> = keys.list(orgId)

    @GetMapping("/api/v1/organizations/{orgId}/api-keys/{id}")
    fun getKey(@PathVariable orgId: UUID, @PathVariable id: UUID): ApiKeyView = keys.get(orgId, id)

    @DeleteMapping("/api/v1/organizations/{orgId}/api-keys/{id}")
    @Operation(summary = "Revoke an API key (effective immediately)")
    fun revokeKey(@PathVariable orgId: UUID, @PathVariable id: UUID): ApiKeyView = keys.revoke(orgId, id)

    // ---------------- webhooks ----------------

    @PostMapping("/api/v1/organizations/{orgId}/webhooks")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Register an https endpoint. The signing secret is returned once.")
    fun createWebhook(@PathVariable orgId: UUID, @Valid @RequestBody b: WebhookRequest): CreatedWebhook =
        webhooks.create(orgId, WebhookInput(b.url, b.description, b.eventTypes))

    @GetMapping("/api/v1/organizations/{orgId}/webhooks")
    fun listWebhooks(@PathVariable orgId: UUID): List<WebhookView> = webhooks.list(orgId)

    @GetMapping("/api/v1/organizations/{orgId}/webhooks/{id}")
    fun getWebhook(@PathVariable orgId: UUID, @PathVariable id: UUID): ResponseEntity<WebhookView> =
        webhooks.get(orgId, id).let { ResponseEntity.ok().eTag("\"${it.version}\"").body(it) }

    @PatchMapping("/api/v1/organizations/{orgId}/webhooks/{id}")
    @Operation(summary = "Change url, description, event types or status (ACTIVE/DISABLED); requires If-Match")
    fun updateWebhook(
        @PathVariable orgId: UUID, @PathVariable id: UUID, @RequestHeader("If-Match") ifMatch: String, @Valid @RequestBody b: WebhookPatchRequest,
    ): ResponseEntity<WebhookView> = webhooks.update(orgId, id, WebhookPatch(b.url, b.description, b.eventTypes, b.status), version(ifMatch))
        .let { ResponseEntity.ok().eTag("\"${it.version}\"").body(it) }

    @DeleteMapping("/api/v1/organizations/{orgId}/webhooks/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deleteWebhook(@PathVariable orgId: UUID, @PathVariable id: UUID) = webhooks.delete(orgId, id)

    @PostMapping("/api/v1/organizations/{orgId}/webhooks/{id}/rotate-secret")
    @Operation(summary = "Replace the signing secret (returned once); the old one stops working immediately")
    fun rotate(@PathVariable orgId: UUID, @PathVariable id: UUID): RotatedSecret = webhooks.rotateSecret(orgId, id)

    @PostMapping("/api/v1/organizations/{orgId}/webhooks/{id}/ping")
    @ResponseStatus(HttpStatus.ACCEPTED)
    fun ping(@PathVariable orgId: UUID, @PathVariable id: UUID): DeliveryView = webhooks.ping(orgId, id)

    @GetMapping("/api/v1/organizations/{orgId}/webhooks/{id}/deliveries")
    fun deliveries(
        @PathVariable orgId: UUID, @PathVariable id: UUID, @RequestParam status: String?, @RequestParam page: Int?, @RequestParam size: Int?,
    ): PageResponse<DeliveryView> = webhooks.deliveries(orgId, id, status, PageRequest.of(page, size))

    @PostMapping("/api/v1/organizations/{orgId}/webhooks/{id}/deliveries/{deliveryId}/redeliver")
    @ResponseStatus(HttpStatus.ACCEPTED)
    fun redeliver(@PathVariable orgId: UUID, @PathVariable id: UUID, @PathVariable deliveryId: UUID): DeliveryView =
        webhooks.redeliver(orgId, id, deliveryId)
}
