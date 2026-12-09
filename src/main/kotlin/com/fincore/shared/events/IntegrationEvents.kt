package com.fincore.shared.events

import java.util.UUID

/**
 * Business modules announce facts that external systems may subscribe to (webhooks). Implementations
 * must write in the caller's transaction, so an event exists if and only if the change committed.
 * Payloads carry identifiers, statuses and amounts only: no personal data, no secrets.
 */
interface IntegrationEvents {
    fun publish(organizationId: UUID, type: String, data: Map<String, Any?>)
}
