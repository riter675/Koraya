package com.fincore.shared

import com.fincore.shared.outbox.equalJitterBackoffMillis
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class OutboxBackoffTest {
    @Test
    fun `retry delay keeps at least half of the exponential delay and never exceeds the cap`() {
        repeat(2_000) {
            assertThat(equalJitterBackoffMillis(1, 1_000, 300_000)).isBetween(500L, 1_000L)
            assertThat(equalJitterBackoffMillis(4, 1_000, 300_000)).isBetween(4_000L, 8_000L)
            assertThat(equalJitterBackoffMillis(20, 1_000, 300_000)).isBetween(150_000L, 300_000L)
        }
    }
}
