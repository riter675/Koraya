package com.fincore.shared.infrastructure

import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.TransactionDefinition
import org.springframework.transaction.support.TransactionTemplate
import java.time.Clock

@Configuration
class InfrastructureConfig {
    @Bean
    fun clock(): Clock = Clock.systemUTC()

    /** Explicit transaction boundary for code that must run in its own transaction. */
    @Bean
    fun requiresNewTransactionTemplate(tm: PlatformTransactionManager): TransactionTemplate =
        TransactionTemplate(tm).apply { propagationBehavior = TransactionDefinition.PROPAGATION_REQUIRES_NEW }
}
