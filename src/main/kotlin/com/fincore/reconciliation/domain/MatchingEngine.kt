package com.fincore.reconciliation.domain

import com.fincore.imports.domain.RecordNormalizer
import java.time.LocalDate
import java.time.temporal.ChronoUnit
import java.util.UUID
import kotlin.math.abs
import kotlin.math.roundToInt

enum class MatchLevel { EXACT, STRONG, APPROXIMATE, MANUAL }

enum class ExceptionType { MISSING_IN_BOOKS, MISSING_IN_STATEMENT, AMOUNT_MISMATCH, DATE_MISMATCH, MULTIPLE_CANDIDATES, REFERENCE_MISSING }

data class Candidate(
    val id: UUID,
    val date: LocalDate,
    val amountMinor: Long,
    val currency: String,
    val reference: String?,
    val description: String,
)

data class Proposal(
    val statementId: UUID,
    val bookId: UUID,
    val level: MatchLevel,
    val confidence: Int,
    /** Only true for unambiguous level-1 matches (exact reference + amount + currency, compatible date). */
    val autoConfirm: Boolean,
    val amountDifference: Long,
    val dateDifferenceDays: Int,
)

data class DetectedException(val transactionId: UUID, val type: ExceptionType, val details: Map<String, Any?>)

data class MatchingResult(val proposals: List<Proposal>, val exceptions: List<DetectedException>)

data class MatchingRules(
    val strongDateToleranceDays: Int = 3,
    val approximateDateToleranceDays: Int = 7,
    /** Max relative amount difference for level 3, in basis points (100 = 1 %). */
    val approximateAmountToleranceBps: Long = 100,
    val approximateMinSimilarity: Double = 0.30,
    /** Level 1 is not auto-confirmed beyond this date gap (suspicious despite matching reference). */
    val exactMaxDateGapDays: Int = 30,
    val maxApproximateProposalsPerItem: Int = 3,
)

/**
 * Pure, deterministic matching (REC-002). Statement side = external (bank/mobile money) lines,
 * book side = internal records. It never decides alone on uncertain data:
 *  L1 exact reference + amount + currency, unique on both sides  -> auto-confirm;
 *  L2 same amount/currency, date within tolerance, mutually unique -> proposal (needs approval);
 *  L3 approximate amount + date + description similarity          -> proposal, confidence < 80.
 * Ambiguity (several candidates) always yields proposals + a MULTIPLE_CANDIDATES exception.
 */
class MatchingEngine(private val rules: MatchingRules = MatchingRules()) {

    fun match(statement: List<Candidate>, books: List<Candidate>, rejectedPairs: Set<Pair<UUID, UUID>> = emptySet()): MatchingResult {
        val proposals = mutableListOf<Proposal>()
        val exceptions = mutableListOf<DetectedException>()
        val usedStatement = HashSet<UUID>()
        val usedBook = HashSet<UUID>()
        val proposedStatement = HashSet<UUID>()
        val proposedBook = HashSet<UUID>()
        fun allowed(s: Candidate, b: Candidate) = (s.id to b.id) !in rejectedPairs && s.currency == b.currency

        // ---- Level 1: exact reference ----
        val booksByRef = books.filter { it.reference != null }.groupBy { normRef(it.reference!!) }
        val stmtByRef = statement.filter { it.reference != null }.groupBy { normRef(it.reference!!) }
        for (s in statement.sortedBy { it.date }) {
            val ref = s.reference?.let(::normRef) ?: continue
            val cands = booksByRef[ref].orEmpty().filter { allowed(s, it) && it.id !in usedBook }
            if (cands.isEmpty()) continue
            val sameRefStatements = stmtByRef[ref].orEmpty()
            if (cands.size == 1 && sameRefStatements.size == 1) {
                val b = cands.single()
                val days = daysBetween(s, b)
                val amountDiff = s.amountMinor - b.amountMinor
                when {
                    amountDiff == 0L && days <= rules.exactMaxDateGapDays -> {
                        proposals += Proposal(s.id, b.id, MatchLevel.EXACT, 100, true, 0, days)
                        usedStatement += s.id; usedBook += b.id
                    }
                    amountDiff != 0L -> {
                        proposals += Proposal(s.id, b.id, MatchLevel.EXACT, 50, false, amountDiff, days)
                        exceptions += DetectedException(s.id, ExceptionType.AMOUNT_MISMATCH,
                            mapOf("bookTransactionId" to b.id.toString(), "statementAmount" to s.amountMinor, "bookAmount" to b.amountMinor, "reference" to s.reference))
                        proposedStatement += s.id; proposedBook += b.id
                    }
                    else -> {
                        proposals += Proposal(s.id, b.id, MatchLevel.EXACT, 70, false, 0, days)
                        exceptions += DetectedException(s.id, ExceptionType.DATE_MISMATCH,
                            mapOf("bookTransactionId" to b.id.toString(), "days" to days, "reference" to s.reference))
                        proposedStatement += s.id; proposedBook += b.id
                    }
                }
            } else {
                cands.forEach { b -> proposals += Proposal(s.id, b.id, MatchLevel.EXACT, 40, false, s.amountMinor - b.amountMinor, daysBetween(s, b)) }
                exceptions += DetectedException(s.id, ExceptionType.MULTIPLE_CANDIDATES,
                    mapOf("level" to "EXACT", "candidates" to cands.map { it.id.toString() }, "reference" to s.reference))
                proposedStatement += s.id; proposedBook += cands.map { it.id }
            }
        }

        // ---- Level 2: same amount + currency, compatible date ----
        fun open(c: Candidate, used: Set<UUID>, proposed: Set<UUID>) = c.id !in used && c.id !in proposed
        val stmtOpen = statement.filter { open(it, usedStatement, proposedStatement) }
        val bookOpen = books.filter { open(it, usedBook, proposedBook) }
        val booksByAmount = bookOpen.groupBy { it.currency to it.amountMinor }
        val stmtByAmount = stmtOpen.groupBy { it.currency to it.amountMinor }
        fun strongCands(s: Candidate) = booksByAmount[s.currency to s.amountMinor].orEmpty()
            .filter { allowed(s, it) && daysBetween(s, it) <= rules.strongDateToleranceDays }
        for (s in stmtOpen.sortedBy { it.date }) {
            val cands = strongCands(s)
            if (cands.isEmpty()) continue
            if (cands.size == 1) {
                val b = cands.single()
                val reverse = stmtByAmount[b.currency to b.amountMinor].orEmpty().filter { allowed(it, b) && daysBetween(it, b) <= rules.strongDateToleranceDays }
                if (reverse.size == 1) {
                    val days = daysBetween(s, b)
                    proposals += Proposal(s.id, b.id, MatchLevel.STRONG, 90 - 5 * days, false, 0, days)
                    proposedStatement += s.id; proposedBook += b.id
                    continue
                }
            }
            cands.forEach { b -> proposals += Proposal(s.id, b.id, MatchLevel.STRONG, 60, false, 0, daysBetween(s, b)) }
            exceptions += DetectedException(s.id, ExceptionType.MULTIPLE_CANDIDATES,
                mapOf("level" to "STRONG", "candidates" to cands.map { it.id.toString() }))
            proposedStatement += s.id; proposedBook += cands.map { it.id }
        }

        // ---- Level 3: approximate ----
        val stmtRest = statement.filter { open(it, usedStatement, proposedStatement) }
        val bookRest = books.filter { open(it, usedBook, proposedBook) }
        for (s in stmtRest) {
            val scored = bookRest.asSequence()
                .filter { allowed(s, it) && sign(it.amountMinor) == sign(s.amountMinor) }
                .mapNotNull { b ->
                    val days = daysBetween(s, b)
                    if (days > rules.approximateDateToleranceDays) return@mapNotNull null
                    val diff = abs(s.amountMinor - b.amountMinor)
                    // diff / |amount| <= bps / 10000, in integer arithmetic.
                    if (diff * 10_000 > abs(s.amountMinor) * rules.approximateAmountToleranceBps) return@mapNotNull null
                    val sim = similarity(s.description, b.description)
                    if (sim < rules.approximateMinSimilarity) return@mapNotNull null
                    val amountScore = if (rules.approximateAmountToleranceBps == 0L) 1.0
                        else 1.0 - (diff * 10_000.0 / abs(s.amountMinor)) / rules.approximateAmountToleranceBps
                    val dateScore = 1.0 - days.toDouble() / (rules.approximateDateToleranceDays + 1)
                    val score = (0.5 * sim + 0.3 * amountScore + 0.2 * dateScore) * 79
                    Proposal(s.id, b.id, MatchLevel.APPROXIMATE, score.roundToInt().coerceIn(1, 79), false, s.amountMinor - b.amountMinor, days)
                }
                .sortedByDescending { it.confidence }
                .take(rules.maxApproximateProposalsPerItem)
                .toList()
            if (scored.isNotEmpty()) {
                proposals += scored
                proposedStatement += s.id; proposedBook += scored.map { it.bookId }
                if (scored.size > 1) exceptions += DetectedException(s.id, ExceptionType.MULTIPLE_CANDIDATES,
                    mapOf("level" to "APPROXIMATE", "candidates" to scored.map { it.bookId.toString() }))
            }
        }

        // ---- Unmatched items ----
        statement.filter { it.id !in usedStatement && it.id !in proposedStatement }.forEach {
            exceptions += DetectedException(it.id, ExceptionType.MISSING_IN_BOOKS, mapOf("amount" to it.amountMinor, "date" to it.date.toString()))
        }
        books.filter { it.id !in usedBook && it.id !in proposedBook }.forEach {
            exceptions += DetectedException(it.id, ExceptionType.MISSING_IN_STATEMENT, mapOf("amount" to it.amountMinor, "date" to it.date.toString()))
        }
        return MatchingResult(proposals, exceptions)
    }

    private fun normRef(r: String) = r.trim().uppercase().replace(Regex("\\s+"), "")
    private fun sign(v: Long) = if (v > 0) 1 else -1
    private fun daysBetween(a: Candidate, b: Candidate) = abs(ChronoUnit.DAYS.between(a.date, b.date)).toInt()

    companion object {
        /** Jaccard similarity of character trigrams over normalized descriptions. */
        fun similarity(a: String, b: String): Double {
            val ta = trigrams(RecordNormalizer.fingerprintText(a))
            val tb = trigrams(RecordNormalizer.fingerprintText(b))
            if (ta.isEmpty() || tb.isEmpty()) return 0.0
            return (ta intersect tb).size.toDouble() / (ta union tb).size
        }

        private fun trigrams(s: String): Set<String> {
            val p = "  $s "
            return (0..p.length - 3).map { p.substring(it, it + 3) }.toSet()
        }
    }
}
