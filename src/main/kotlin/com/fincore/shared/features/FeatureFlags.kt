package com.fincore.shared.features

import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Component
import java.security.MessageDigest
import java.util.UUID

/** Switchable features and what happens without a row in `feature_flag`. A flag never replaces an authorization check. */
enum class Feature(val key: String, val enabledByDefault: Boolean) {
    IMPORT_MAPPING_MEMORY("import.mapping_memory", true),
    FIRST_STEPS("guidance.first_steps", true),
    MONTH_REVIEW("guidance.month_review", true),
    FIRST_OPERATION("personal.first_operation", true),
    MONTHLY_SUMMARY("personal.monthly_summary", true),
    REMINDERS("notifications.reminders", true),
}

/**
 * Operator-controlled flags, read on each evaluation so a switch acts at once and without a deployment. The unit is the
 * space (organization or personal space), never the person: colleagues always see the same product.
 */
@Component
class FeatureFlags(private val jdbc: JdbcClient) {
    private data class Row(val key: String, val experiment: Boolean, val enabled: Boolean, val percent: Int)

    fun isEnabled(feature: Feature, spaceId: UUID): Boolean {
        val row = rows().firstOrNull { it.key == feature.key } ?: return feature.enabledByDefault
        return row.enabled && inRollout(row.key, spaceId, row.percent)
    }

    fun states(spaceId: UUID): Map<Feature, Boolean> {
        val rows = rows().associateBy { it.key }
        return Feature.entries.associateWith { f -> rows[f.key]?.let { it.enabled && inRollout(it.key, spaceId, it.percent) } ?: f.enabledByDefault }
    }

    /** Running experiments of a space: flag key -> `treatment` or `control`. */
    fun experiments(spaceId: UUID): Map<String, String> = rows().filter { it.experiment && it.enabled }
        .associate { it.key to if (inRollout(it.key, spaceId, it.percent)) "treatment" else "control" }

    private fun rows(): List<Row> = jdbc.sql("SELECT flag_key, kind, enabled, rollout_percent FROM feature_flag")
        .query { rs, _ -> Row(rs.getString(1), rs.getString(2) == "EXPERIMENT", rs.getBoolean(3), rs.getInt(4)) }.list()

    companion object {
        /** Stable: the same space always gets the same answer, and raising the percentage only adds spaces. */
        fun inRollout(key: String, spaceId: UUID, percent: Int): Boolean = bucket(key, spaceId) < percent * 100

        /** 0..9999, independent between flags. */
        internal fun bucket(key: String, spaceId: UUID): Int {
            val d = MessageDigest.getInstance("SHA-256").digest("$key:$spaceId".toByteArray())
            val n = ((d[0].toInt() and 0xff) shl 24) or ((d[1].toInt() and 0xff) shl 16) or ((d[2].toInt() and 0xff) shl 8) or (d[3].toInt() and 0xff)
            return Integer.remainderUnsigned(n, 10_000)
        }
    }
}
