package com.fincore.shared.api

import io.swagger.v3.oas.models.Components
import io.swagger.v3.oas.models.OpenAPI
import io.swagger.v3.oas.models.info.Info
import io.swagger.v3.oas.models.security.SecurityRequirement
import io.swagger.v3.oas.models.security.SecurityScheme
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration
class OpenApiConfig {
    @Bean
    fun fincoreOpenApi(): OpenAPI = OpenAPI()
        .info(
            Info()
                .title("Fintech Core API")
                .version("v1")
                .description(
                    "Financial operations platform: identity, organizations, imports, transaction registry and " +
                        "reconciliation. Errors follow RFC 9457 (application/problem+json) with a stable `code`. " +
                        "Transactions are an imported registry, not a ledger: no endpoint moves money.",
                ),
        )
        .components(
            Components().addSecuritySchemes(
                BEARER,
                SecurityScheme()
                    .type(SecurityScheme.Type.HTTP)
                    .scheme("bearer")
                    .description("Opaque access token from POST /api/v1/auth/login (15 min). Not a JWT."),
            ),
        )
        .addSecurityItem(SecurityRequirement().addList(BEARER))

    companion object {
        const val BEARER = "bearerAuth"
    }
}
