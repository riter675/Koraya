package com.fincore.productintel

import com.fincore.shared.events.ProductEvent
import com.fincore.shared.features.Feature
import com.fincore.shared.features.FeatureFlags
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import java.util.UUID

class ProductVocabularyTest {
    @Test
    fun `only listed properties with listed values are accepted`() {
        assertThat(ProductEvent.OPERATION_RECORDED.problemWith(mapOf("direction" to "IN"))).isNull()
        assertThat(ProductEvent.OPERATION_RECORDED.problemWith(emptyMap())).isNull()
        assertThat(ProductEvent.OPERATION_RECORDED.problemWith(mapOf("amount" to "25000"))).contains("amount")
        // The offending value never reaches a log.
        assertThat(ProductEvent.OPERATION_RECORDED.problemWith(mapOf("direction" to "Loyer de Kofi"))).contains("direction").doesNotContain("Kofi")
    }

    @Test
    fun `no property can carry an amount, a date or free text`() {
        for (e in ProductEvent.entries) {
            assertThat(e.wireName).matches("[a-z_]{1,40}")
            for ((k, values) in e.properties) {
                assertThat(k).`as`("$e").doesNotContain("amount", "currency", "category", "label", "description", "counterparty", "name")
                assertThat(values).`as`("$e.$k").isNotEmpty().allMatch { Regex("[A-Z0-9_]+").matches(it) && !Regex("[0-9]+").matches(it) }
            }
        }
    }

    @Test
    fun `rollout is stable, monotonic, close to the percentage and independent between flags`() {
        val spaces = (1..10_000).map { UUID(it * 7919L, it * 104729L) }
        for (pct in listOf(0, 10, 50, 100)) {
            val on = spaces.count { FeatureFlags.inRollout("a.flag", it, pct) }
            assertThat(on / 100.0).`as`("$pct %").isBetween(pct - 2.0, pct + 2.0)
        }
        assertThat(spaces.filter { FeatureFlags.inRollout("a.flag", it, 10) }).allMatch { FeatureFlags.inRollout("a.flag", it, 50) }
        val both = spaces.count { FeatureFlags.inRollout("a.flag", it, 50) && FeatureFlags.inRollout("b.flag", it, 50) }
        assertThat(both / 100.0).isBetween(23.0, 27.0)
        assertThat(Feature.entries.map { it.key }).doesNotHaveDuplicates()
    }

    @Test
    fun `measurement cannot start without a real key, and the key is never printed`() {
        assertThat(ProductAnalyticsProperties().enabled).isFalse()
        assertThatThrownBy { ProductAnalyticsProperties(enabled = true) }.hasMessageContaining("pseudonym-key is required")
        val tooShort = java.util.Base64.getEncoder().encodeToString(ByteArray(9) { 7 })
        assertThatThrownBy { ProductAnalyticsProperties(true, tooShort) }.hasMessageContaining("32 bytes")
        val key = java.util.Base64.getEncoder().encodeToString(ByteArray(32) { 7 })
        val props = ProductAnalyticsProperties(true, key)
        assertThat(props.toString()).doesNotContain(key)
        val id = UUID.randomUUID(); val p = Pseudonyms(props)
        assertThat(p.subject(id)).hasSize(64).isEqualTo(p.subject(id)).isNotEqualTo(p.space(id)).doesNotContain(id.toString())
    }
}
