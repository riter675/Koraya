package com.fincore.notifications

import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test

class ExpoPushSenderTest {
    @Test
    fun `tickets are read in order and errors keep their reason`() {
        val json = """{"data":[{"status":"ok","id":"a"},{"status":"error","message":"gone","details":{"error":"DeviceNotRegistered"}},{"status":"error","message":"?"}]}"""
        assertThat(ExpoPushSender.parseTickets(json, 3)).containsExactly(
            PushTicket(true), PushTicket(false, "DeviceNotRegistered"), PushTicket(false, "Unknown"),
        )
    }

    @Test
    fun `a response that does not match the request is an error, never a silent success`() {
        assertThatThrownBy { ExpoPushSender.parseTickets("""{"data":[{"status":"ok"}]}""", 2) }.isInstanceOf(IllegalStateException::class.java)
        assertThatThrownBy { ExpoPushSender.parseTickets("""{"errors":[{"code":"VALIDATION_ERROR"}]}""", 1) }.isInstanceOf(IllegalStateException::class.java)
    }

    @Test
    fun `only Expo push tokens are accepted`() {
        assertThat(PushDeviceService.TOKEN.matches("ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]")).isTrue()
        assertThat(PushDeviceService.TOKEN.matches("ExpoPushToken[abc-DEF_123456]")).isTrue()
        assertThat(PushDeviceService.TOKEN.matches("ExponentPushToken[short]")).isFalse()
        assertThat(PushDeviceService.TOKEN.matches("https://evil.example/ExponentPushToken[xxxxxxxxxx]")).isFalse()
        assertThat(PushDeviceService.TOKEN.matches("fcm:abcdefghijk")).isFalse()
    }
}
