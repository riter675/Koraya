package com.fincore.shared.security

import com.fincore.shared.api.ProblemDetailsHandler
import com.fincore.shared.domain.TooManyRequestsException
import jakarta.servlet.FilterChain
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.beans.factory.annotation.Value
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken
import org.springframework.security.authorization.AuthorizationDecision
import org.springframework.security.config.annotation.web.builders.HttpSecurity
import org.springframework.security.config.http.SessionCreationPolicy
import org.springframework.security.core.context.SecurityContextHolder
import org.springframework.security.web.SecurityFilterChain
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter
import org.springframework.security.web.util.matcher.IpAddressMatcher
import org.springframework.web.filter.OncePerRequestFilter
import tools.jackson.databind.json.JsonMapper

/**
 * Stateless API security: opaque bearer access tokens resolved against the session store on
 * every request (immediate revocation). CSRF protection is disabled because no ambient
 * credential (cookie) is used: browsers cannot attach the Authorization header cross-site.
 */
@Configuration
class SecurityConfig {
    @Bean
    fun securityFilterChain(
        http: HttpSecurity,
        authenticator: BearerTokenAuthenticator,
        apiKeys: ApiKeyAuthenticator,
        rateLimiter: RateLimiter,
        mapper: JsonMapper,
        @Value("\${fincore.management.metrics-allowed-cidrs:127.0.0.1/32,::1/128}") metricsCidrs: List<String>,
    ): SecurityFilterChain {
        // Operational metrics are not tenant data and must not be readable by any signed-up user:
        // only scrapers from the allowed networks (socket address; forwarded headers are not trusted).
        val metricsNetworks = metricsCidrs.map(String::trim).filter(String::isNotEmpty).map(::IpAddressMatcher)
        http
            .csrf { it.disable() }
            .cors { it.disable() }
            .httpBasic { it.disable() }
            .formLogin { it.disable() }
            .logout { it.disable() }
            .requestCache { it.disable() }
            .sessionManagement { it.sessionCreationPolicy(SessionCreationPolicy.STATELESS) }
            .headers { h ->
                h.contentTypeOptions { }
                h.frameOptions { it.deny() }
                h.httpStrictTransportSecurity { it.includeSubDomains(true).maxAgeInSeconds(31_536_000) }
                h.referrerPolicy { it.policy(ReferrerPolicyHeaderWriter.ReferrerPolicy.NO_REFERRER) }
                h.contentSecurityPolicy { it.policyDirectives("default-src 'none'; frame-ancestors 'none'") }
                h.cacheControl { }
            }
            .authorizeHttpRequests { a ->
                a.requestMatchers(
                    "/api/v1/auth/register", "/api/v1/auth/login", "/api/v1/auth/refresh", "/api/v1/auth/mfa/verify",
                    "/api/v1/auth/password/reset", "/api/v1/auth/password/reset/confirm",
                    "/api/v1/auth/email/verify", "/api/v1/auth/email/verify/resend",
                ).permitAll()
                a.requestMatchers("/actuator/health", "/actuator/health/**", "/actuator/info").permitAll()
                a.requestMatchers("/actuator/prometheus", "/actuator/metrics", "/actuator/metrics/**").access { _, ctx ->
                    AuthorizationDecision(metricsNetworks.any { it.matches(ctx.request) })
                }
                a.requestMatchers("/actuator/**").denyAll()
                a.requestMatchers("/v3/api-docs", "/v3/api-docs.yaml", "/v3/api-docs/**", "/swagger-ui.html", "/swagger-ui/**").permitAll()
                a.requestMatchers("/error").permitAll()
                a.anyRequest().authenticated()
            }
            .exceptionHandling { e ->
                e.authenticationEntryPoint { req, res, _ -> writeProblem(mapper, req, res, HttpStatus.UNAUTHORIZED, "UNAUTHORIZED", "Authentication required.") }
                e.accessDeniedHandler { req, res, _ -> writeProblem(mapper, req, res, HttpStatus.FORBIDDEN, "FORBIDDEN", "Access denied.") }
            }
            .addFilterBefore(
                BearerTokenFilter(authenticator, apiKeys, rateLimiter) { req, res, e ->
                    res.setHeader("Retry-After", e.retryAfterSeconds.toString())
                    writeProblem(mapper, req, res, HttpStatus.TOO_MANY_REQUESTS, e.code, e.message)
                },
                UsernamePasswordAuthenticationFilter::class.java,
            )
        return http.build()
    }

    private fun writeProblem(mapper: JsonMapper, req: HttpServletRequest, res: HttpServletResponse, status: HttpStatus, code: String, detail: String) {
        res.status = status.value()
        res.contentType = MediaType.APPLICATION_PROBLEM_JSON_VALUE
        if (status == HttpStatus.UNAUTHORIZED) res.setHeader("WWW-Authenticate", "Bearer")
        mapper.writeValue(res.outputStream, ProblemDetailsHandler.problem(status, code, detail, req))
    }
}

/**
 * Resolves `Authorization: Bearer …`: API keys (prefix `fck_`) or session access tokens. Calls are rate
 * limited per key or per user here, before any controller work; a refusal is answered as Problem Details.
 */
class BearerTokenFilter(
    private val authenticator: BearerTokenAuthenticator,
    private val apiKeys: ApiKeyAuthenticator,
    private val rateLimiter: RateLimiter,
    private val tooManyRequests: (HttpServletRequest, HttpServletResponse, TooManyRequestsException) -> Unit,
) : OncePerRequestFilter() {
    override fun doFilterInternal(request: HttpServletRequest, response: HttpServletResponse, chain: FilterChain) {
        val header = request.getHeader("Authorization")
        if (header != null && header.startsWith("Bearer ", ignoreCase = true)) {
            val token = header.substring(7).trim()
            if (token.length in 16..256) {
                val principal: Principal? =
                    if (token.startsWith(ApiKeyAuthenticator.API_KEY_PREFIX)) apiKeys.authenticate(token) else authenticator.authenticate(token)
                try {
                    when (principal) {
                        is ApiKeyPrincipal -> rateLimiter.check("api-key", principal.keyId.toString(), principal.rateLimitPerMinute)
                        // General per-person budget for session calls (bucket `api`, configurable).
                        is AuthenticatedUser -> rateLimiter.check("api", principal.userId.toString())
                        null -> {}
                    }
                } catch (e: TooManyRequestsException) {
                    tooManyRequests(request, response, e)
                    return
                }
                if (principal != null) {
                    SecurityContextHolder.getContext().authentication =
                        UsernamePasswordAuthenticationToken.authenticated(principal, null, emptyList())
                }
            }
        }
        chain.doFilter(request, response)
    }
}
