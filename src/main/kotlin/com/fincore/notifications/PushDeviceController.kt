package com.fincore.notifications

import com.fincore.shared.security.CurrentUser
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.tags.Tag
import jakarta.validation.Valid
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Size
import org.springframework.http.HttpStatus
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController

data class PushDeviceRequest(
    @field:NotBlank @field:Size(max = 200) val token: String? = null,
    @field:NotNull val platform: PushPlatform? = null,
)

data class PushDeviceTokenRequest(@field:NotBlank @field:Size(max = 200) val token: String? = null)

@RestController
@RequestMapping("/api/v1/me/push-devices")
@Tag(name = "Notifications", description = "Push notification devices of the signed-in person (mobile app).")
class PushDeviceController(private val devices: PushDeviceService) {

    @Operation(summary = "Register this device's Expo push token for the current session. Re-registering refreshes it.")
    @PutMapping
    fun registerDevice(@Valid @RequestBody body: PushDeviceRequest): PushDeviceView {
        val user = CurrentUser.get()
        return devices.register(user.userId, user.sessionId, body.token!!, body.platform!!)
    }

    @Operation(summary = "Stop notifications to this device (call before signing out). Idempotent.")
    @PostMapping("/unregister")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun unregisterDevice(@Valid @RequestBody body: PushDeviceTokenRequest) {
        devices.unregister(CurrentUser.get().userId, body.token!!)
    }
}
