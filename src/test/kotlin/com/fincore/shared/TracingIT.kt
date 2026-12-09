package com.fincore.shared

import com.fincore.support.IntegrationTest
import io.opentelemetry.api.trace.SpanKind
import io.opentelemetry.sdk.common.CompletableResultCode
import io.opentelemetry.sdk.trace.data.SpanData
import io.opentelemetry.sdk.trace.export.SpanExporter
import org.assertj.core.api.Assertions.assertThat
import org.awaitility.Awaitility
import org.junit.jupiter.api.Test
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Import
import org.springframework.test.context.TestPropertySource
import java.time.Duration
import java.util.concurrent.CopyOnWriteArrayList

/** OpenTelemetry tracing: incoming W3C trace context is continued and spans reach the configured exporter. */
@Import(TracingIT.CapturingExporterConfig::class)
@TestPropertySource(properties = [
    "management.tracing.sampling.probability=1.0",
    "management.tracing.export.enabled=true",
    "management.opentelemetry.tracing.export.schedule-delay=100ms",
])
class TracingIT : IntegrationTest() {

    class CapturingExporter : SpanExporter {
        val spans = CopyOnWriteArrayList<SpanData>()
        override fun export(batch: Collection<SpanData>): CompletableResultCode { spans += batch; return CompletableResultCode.ofSuccess() }
        override fun flush(): CompletableResultCode = CompletableResultCode.ofSuccess()
        override fun shutdown(): CompletableResultCode = CompletableResultCode.ofSuccess()
    }

    @TestConfiguration(proxyBeanMethods = false)
    class CapturingExporterConfig {
        @Bean fun capturingExporter() = CapturingExporter()
    }

    @org.springframework.beans.factory.annotation.Autowired lateinit var exporter: CapturingExporter

    @Test
    fun `server spans continue the caller's trace and carry no credentials`() {
        val s = api.signUp()
        val traceId = "4bf92f3577b34da6a3ce929d0e0e4736"
        api.call("GET", "/api/v1/me", token = s.accessToken, headers = mapOf("traceparent" to "00-$traceId-00f067aa0ba902b7-01"))
        Awaitility.await().atMost(Duration.ofSeconds(10)).until { exporter.spans.any { it.traceId == traceId && it.kind == SpanKind.SERVER } }
        val server = exporter.spans.single { it.traceId == traceId && it.kind == SpanKind.SERVER }
        assertThat(server.parentSpanId).`as`("continues the remote parent").isEqualTo("00f067aa0ba902b7")
        assertThat(server.attributes.asMap().values.map { it.toString() }).contains("/api/v1/me")
        val all = exporter.spans.filter { it.traceId == traceId }
        assertThat(all.flatMap { sp -> sp.attributes.asMap().values.map { it.toString() } }).noneMatch { it.contains(s.accessToken) }
    }
}
