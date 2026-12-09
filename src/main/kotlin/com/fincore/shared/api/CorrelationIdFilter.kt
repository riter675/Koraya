package com.fincore.shared.api

import jakarta.servlet.FilterChain
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.slf4j.MDC
import org.springframework.core.Ordered
import org.springframework.core.annotation.Order
import org.springframework.stereotype.Component
import org.springframework.web.filter.OncePerRequestFilter
import java.util.UUID

/**
 * Assigns every request a correlation id (accepted from X-Request-Id when well-formed,
 * generated otherwise), exposes it in the MDC for structured logs and echoes it back.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
class CorrelationIdFilter : OncePerRequestFilter() {
    override fun doFilterInternal(request: HttpServletRequest, response: HttpServletResponse, chain: FilterChain) {
        val incoming = request.getHeader(HEADER)
        val requestId = if (incoming != null && SAFE.matches(incoming)) incoming else UUID.randomUUID().toString()
        MDC.put(MDC_KEY, requestId)
        request.setAttribute(MDC_KEY, requestId)
        response.setHeader(HEADER, requestId)
        try {
            chain.doFilter(request, response)
        } finally {
            MDC.remove(MDC_KEY)
        }
    }

    companion object {
        const val HEADER = "X-Request-Id"
        const val MDC_KEY = com.fincore.shared.infrastructure.RequestContext.REQUEST_ID_KEY
        private val SAFE = Regex("^[A-Za-z0-9._-]{8,64}$")

        fun current(): String? = MDC.get(MDC_KEY)
    }
}
