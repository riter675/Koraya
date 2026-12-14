package com.fincore.shared.infrastructure

import org.springframework.boot.context.properties.ConfigurationProperties

/**
 * Server-side switch of KORAYA Personnel (decision D3). Off by default and in production: every personal space then
 * answers 404, whatever the caller's permissions, and the web and mobile clients hide the entry point. It only ever
 * closes access: authorization (membership, permission, space kind) is checked in full when it is on. Data export
 * and account closure, which include and erase the personal space, work either way.
 */
@ConfigurationProperties(prefix = "fincore.personal")
data class PersonalFeature(val enabled: Boolean = false)
