package com.fincore.shared.events

import java.util.UUID

/**
 * Closed vocabulary of usage events (ADR-0026). Each property lists its allowed values: an amount, a label, a category
 * or any free text cannot be recorded, because there is no value to put it in.
 */
enum class ProductEvent(val properties: Map<String, Set<String>> = emptyMap()) {
    /** The person agreed to usage measurement: the earliest moment their space can be seen. */
    MEASUREMENT_STARTED,
    SPACE_CREATED,
    ACCOUNT_ADDED(mapOf("source_type" to setOf("BANK", "MOBILE_MONEY", "PAYMENT_PROVIDER", "INTERNAL_BOOKS", "CASH", "OTHER"))),
    BALANCE_DECLARED,
    OPERATION_RECORDED(mapOf("direction" to setOf("IN", "OUT"))),
    IMPORT_SUBMITTED(mapOf("format" to setOf("CSV", "XLSX"), "mapping" to setOf("REUSED", "NEW"))),
    IMPORT_FINISHED(mapOf("result" to setOf("COMPLETED", "COMPLETED_WITH_ERRORS", "REJECTED"))),
    MATCH_DECIDED(mapOf("decision" to setOf("APPROVED", "REJECTED"))),
    EXPENSE_SUBMITTED,
    EXPENSE_DECIDED(mapOf("decision" to setOf("APPROVED", "REJECTED"), "delay" to setOf("SAME_DAY", "WITHIN_3_DAYS", "WITHIN_7_DAYS", "LONGER"))),
    MEMBER_JOINED,
    MONTH_REVIEW_COMPLETED(mapOf("open_items" to setOf("NONE", "SOME"))),
    REPORT_EXPORTED,
    FIRST_STEPS_DISMISSED,
    INSIGHT_RATED(mapOf("insight" to setOf("MONTHLY_SUMMARY", "MONTH_REVIEW"), "answer" to setOf("USEFUL", "NOT_USEFUL"))),
    NOTIFICATION_SENT(mapOf("kind" to NOTIFICATION_KINDS, "channel" to setOf("IN_APP", "EMAIL", "BOTH"))),
    NOTIFICATION_READ(mapOf("kind" to NOTIFICATION_KINDS)),
    ;

    val wireName: String get() = name.lowercase()

    /** Null when [values] fit the vocabulary, otherwise what is wrong (never the offending value). */
    fun problemWith(values: Map<String, String>): String? =
        values.entries.firstOrNull { (k, v) -> properties[k]?.contains(v) != true }?.let { "property '${it.key}' is unknown or has a value outside its list" }
}

private val NOTIFICATION_KINDS = setOf("APPROVALS_WAITING", "MONTH_REVIEW_DUE", "MONTHLY_SUMMARY")

/**
 * Business modules report a completed step. Implementations write in the caller's transaction (the event exists only if
 * the change commits), record nothing unless the person agreed, and never make the business operation fail.
 */
interface ProductEvents {
    fun record(event: ProductEvent, spaceId: UUID, actorId: UUID, properties: Map<String, String> = emptyMap())
}
