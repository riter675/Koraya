package com.fincore.developer.infrastructure

import com.fincore.developer.application.SendResult
import com.fincore.developer.application.WebhookProperties
import com.fincore.developer.application.WebhookSender
import org.springframework.stereotype.Component
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.net.http.HttpTimeoutException
import java.time.Duration

/**
 * JDK HTTP client: redirects are never followed (a redirect could point at an internal address after the
 * SSRF check), short timeouts, response body discarded. Errors are reduced to a class name: no response
 * content from the remote is stored.
 */
@Component
class JdkWebhookSender(private val props: WebhookProperties) : WebhookSender {
    private val client: HttpClient = HttpClient.newBuilder()
        .followRedirects(HttpClient.Redirect.NEVER)
        .connectTimeout(Duration.ofMillis(props.connectTimeoutMillis))
        .version(HttpClient.Version.HTTP_1_1)
        .build()

    override fun send(url: URI, headers: Map<String, String>, body: String): SendResult {
        val request = HttpRequest.newBuilder(url)
            .timeout(Duration.ofMillis(props.requestTimeoutMillis))
            .POST(HttpRequest.BodyPublishers.ofString(body, Charsets.UTF_8))
            .apply { headers.forEach { (k, v) -> header(k, v) } }
            .build()
        return try {
            val response = client.send(request, HttpResponse.BodyHandlers.discarding())
            SendResult(response.statusCode(), null)
        } catch (e: HttpTimeoutException) {
            SendResult(null, "Timeout")
        } catch (e: java.io.IOException) {
            SendResult(null, "Connection error (${e.javaClass.simpleName})")
        }
    }
}
