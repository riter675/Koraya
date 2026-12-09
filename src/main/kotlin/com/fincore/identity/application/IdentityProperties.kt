package com.fincore.identity.application

import org.springframework.boot.context.properties.ConfigurationProperties
import java.time.Duration

@ConfigurationProperties(prefix = "fincore.identity")
data class IdentityProperties(
    val accessTokenTtl: Duration = Duration.ofMinutes(15),
    val sessionTtl: Duration = Duration.ofDays(30),
    val mfaChallengeTtl: Duration = Duration.ofMinutes(5),
    val mfaChallengeMaxAttempts: Int = 5,
    val emailVerificationTtl: Duration = Duration.ofHours(24),
    val passwordResetTtl: Duration = Duration.ofMinutes(30),
    val maxFailedLogins: Int = 5,
    val lockoutBase: Duration = Duration.ofMinutes(15),
    val lockoutMax: Duration = Duration.ofHours(24),
    val totpIssuer: String = "FinCore",
    val recoveryCodeCount: Int = 10,
)
