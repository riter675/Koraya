package com.fincore.support

import com.fincore.shared.infrastructure.RequestContext
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.web.method.HandlerMethod
import org.springframework.web.servlet.HandlerInterceptor
import org.springframework.web.servlet.HandlerMapping
import org.springframework.web.servlet.config.annotation.InterceptorRegistry
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer
import java.util.concurrent.CopyOnWriteArrayList

/**
 * Records every state-changing request handled during the integration suite, with its correlation id, so
 * [com.fincore.audit.AuditCoverageIT] can check afterwards that each successful call left an audit event.
 * Static on purpose: several Spring contexts (tests with their own properties) feed the same list.
 */
object AuditCoverageRecorder {
    /** [auditActions]: actions committed under this request's correlation id, read from the context's own database. */
    data class Call(val handler: String, val method: String, val pattern: String, val status: Int, val requestId: String?, val auditActions: Set<String>, val replayed: Boolean)

    val calls = CopyOnWriteArrayList<Call>()
    private val MUTATING = setOf("POST", "PUT", "PATCH", "DELETE")

    fun handlerKey(h: HandlerMethod) = "${h.beanType.simpleName}.${h.method.name}"

    // Each test context has its own PostgreSQL container, so the lookup happens here, against this context's database,
    // once the business transaction has committed (afterCompletion runs after the handler returned).
    class Interceptor(private val jdbc: JdbcClient) : HandlerInterceptor {
        override fun afterCompletion(request: HttpServletRequest, response: HttpServletResponse, handler: Any, ex: Exception?) {
            if (handler !is HandlerMethod || request.method !in MUTATING) return
            val pattern = request.getAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE) as? String ?: request.requestURI
            val requestId = RequestContext.requestId()
            val actions = if (requestId == null) emptySet() else
                jdbc.sql("SELECT action FROM audit_event WHERE request_id = :r").param("r", requestId).query(String::class.java).list().filterNotNull().toSet()
            val replayed = response.getHeader("Idempotent-Replayed") == "true" // a replay executes nothing, so it audits nothing
            calls += Call(handlerKey(handler), request.method, pattern, response.status, requestId, actions, replayed)
        }
    }

    class WebConfig(private val jdbc: JdbcClient) : WebMvcConfigurer {
        override fun addInterceptors(registry: InterceptorRegistry) {
            registry.addInterceptor(Interceptor(jdbc))
        }
    }
}
