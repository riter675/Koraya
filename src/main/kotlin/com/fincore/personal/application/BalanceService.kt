package com.fincore.personal.application

import com.fincore.shared.events.ProductEvents
import com.fincore.shared.events.ProductEvent
import com.fincore.audit.application.AuditEntry
import com.fincore.audit.application.AuditService
import com.fincore.authorization.AccessGuard
import com.fincore.authorization.Permission
import com.fincore.financialdata.application.SourceAccountService
import com.fincore.shared.domain.BusinessRuleException
import com.fincore.shared.domain.ConflictException
import com.fincore.shared.domain.NotFoundException
import com.fincore.shared.domain.ValidationException
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.math.BigDecimal
import java.sql.Date
import java.sql.ResultSet
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID

data class BalanceDeclarationView(
    val id: UUID, val accountId: UUID, val balanceMinor: Long, val currency: String, val asOfDate: LocalDate, val note: String?,
    val declaredBy: UUID, val declaredAt: Instant, val withdrawn: Boolean, val withdrawnAt: Instant?,
)

/**
 * How a balance figure was obtained. DECLARED_PLUS_FLOWS: the latest active declaration plus every counted operation
 * booked after its date. NONE: nothing was declared, so there is no balance, only flows. An imported statement
 * balance will be a third basis when imports learn to read it.
 */
enum class BalanceBasis { DECLARED_PLUS_FLOWS, NONE }

data class AccountBalance(
    val accountId: UUID, val accountName: String, val sourceType: String, val currency: String,
    val basis: BalanceBasis,
    /** Present with DECLARED_PLUS_FLOWS: the figure the owner declared, at the end of [declaredAsOf]. */
    val declaredBalanceMinor: Long?, val declaredAsOf: LocalDate?, val declarationId: UUID?,
    /** Counted operations booked after the declaration date (all of them when nothing was declared). */
    val flowsSinceMinor: Long, val operationsSince: Long,
    /** declared + flows since; null when [basis] is NONE. An estimate, never a verified bank balance. */
    val estimatedBalanceMinor: Long?,
    val lastOperationDate: LocalDate?,
)

data class CurrencyTotal(val currency: String, val estimatedBalanceMinor: Long, val accountsWithEstimate: Int, val accountsWithoutBalance: Int)

data class BalanceOverview(
    val nature: String = "ESTIMATED_FROM_DECLARATIONS_NOT_A_VERIFIED_BALANCE",
    val accounts: List<AccountBalance>,
    /** Per currency: amounts in different currencies are never added together. */
    val totals: List<CurrencyTotal>,
    /** Archived accounts that still hold a declaration or counted operations: left out of [accounts] and [totals] (R5). */
    val archivedAccountsLeftOut: Int = 0,
)

/** [expensesMinor] excludes transfer fees, which are shown apart and included in [netMinor]. */
data class PersonalFlows(
    val currency: String, val incomeMinor: Long, val expensesMinor: Long, val transferFeesMinor: Long, val netMinor: Long,
    val operations: Long, val transfers: Long,
)

data class PersonalOverview(
    val nature: String = "COUNTED_OPERATIONS_EXCLUDING_TRANSFERS",
    val from: LocalDate, val to: LocalDate,
    val byCurrency: List<PersonalFlows>,
    val excludedOperations: Long,
    val lastImportAt: Instant?,
)

/**
 * Declared balances, estimated balances and the personal overview (ADR-0025). Every figure says how it was obtained;
 * excluded operations count nowhere; transfers move balances but are neither income nor expense; currencies are
 * never added together. Sums are computed as NUMERIC and converted exactly, or refused.
 */
@Service
class BalanceService(
    private val jdbc: JdbcClient,
    private val guard: AccessGuard,
    private val audit: AuditService,
    private val accounts: SourceAccountService,
    private val product: ProductEvents,
) {

    @Transactional
    fun declare(orgId: UUID, accountId: UUID, balanceMinor: Long, asOfDate: LocalDate, note: String?): BalanceDeclarationView {
        val access = guard.require(orgId, Permission.BALANCE_DECLARE)
        val account = accounts.findAccount(orgId, accountId, lockForShare = true)
        if (asOfDate.isAfter(LocalDate.now(ZONE)) || asOfDate.isBefore(LocalDate.of(2000, 1, 1))) {
            throw ValidationException("asOfDate must be between 2000-01-01 and today", code = "INVALID_DATE")
        }
        if (balanceMinor > DeclaredTransactionService.MAX_AMOUNT || balanceMinor < -DeclaredTransactionService.MAX_AMOUNT) {
            throw ValidationException("balanceMinor is out of range", code = "INVALID_AMOUNT")
        }
        val cleanNote = note?.trim()?.takeIf { it.isNotEmpty() }
        if ((cleanNote?.length ?: 0) > 200) throw ValidationException("note exceeds 200 characters")
        val id = UUID.randomUUID()
        jdbc.sql(
            """
            INSERT INTO balance_declaration (id, organization_id, account_id, balance_minor, currency, as_of_date, note, declared_by)
            VALUES (:id, :org, :acc, :b, :cur, :d, :n, :by)
            """.trimIndent(),
        ).param("id", id).param("org", orgId).param("acc", accountId).param("b", balanceMinor).param("cur", account.currency)
            .param("d", Date.valueOf(asOfDate)).param("n", cleanNote).param("by", access.userId).update()
        audit.record(AuditEntry("balance.declared", actorUserId = access.userId, organizationId = orgId, objectType = "balance_declaration",
            objectId = id.toString(), metadata = mapOf("accountId" to accountId.toString(), "asOfDate" to asOfDate.toString())))
        product.record(ProductEvent.BALANCE_DECLARED, orgId, access.userId)
        return load(orgId, id)
    }

    /** A wrong declaration is withdrawn, never edited or deleted: it stays in the history, flagged. */
    @Transactional
    fun withdraw(orgId: UUID, id: UUID): BalanceDeclarationView {
        val access = guard.require(orgId, Permission.BALANCE_DECLARE)
        val n = jdbc.sql("UPDATE balance_declaration SET withdrawn_at = now(), withdrawn_by = :u WHERE id = :id AND organization_id = :org AND withdrawn_at IS NULL")
            .param("u", access.userId).param("id", id).param("org", orgId).update()
        if (n == 0) {
            load(orgId, id) // 404 when it does not exist
            throw ConflictException("The declaration is already withdrawn", "ALREADY_WITHDRAWN")
        }
        audit.record(AuditEntry("balance.withdrawn", actorUserId = access.userId, organizationId = orgId, objectType = "balance_declaration", objectId = id.toString()))
        return load(orgId, id)
    }

    @Transactional(readOnly = true)
    fun declarations(orgId: UUID, accountId: UUID?): List<BalanceDeclarationView> {
        guard.require(orgId, Permission.BALANCE_READ)
        val filter = if (accountId != null) " AND account_id = :acc" else ""
        return jdbc.sql("$DECLARATION_SELECT WHERE organization_id = :org$filter ORDER BY as_of_date DESC, declared_at DESC LIMIT 500")
            .param("org", orgId).apply { if (accountId != null) param("acc", accountId) }.query { rs, _ -> map(rs) }.list()
    }

    @Transactional(readOnly = true)
    fun balances(orgId: UUID): BalanceOverview {
        guard.require(orgId, Permission.BALANCE_READ)
        val rows = jdbc.sql(
            """
            SELECT a.id, a.name, s.type, a.currency, d.id AS decl_id, d.balance_minor, d.as_of_date,
                   coalesce(f.total, 0) AS flows, coalesce(f.n, 0) AS n, f.last_date
            FROM financial_account a
            JOIN financial_source s ON s.id = a.source_id
            LEFT JOIN LATERAL (
                SELECT id, balance_minor, as_of_date FROM balance_declaration
                WHERE account_id = a.id AND organization_id = a.organization_id AND withdrawn_at IS NULL
                ORDER BY as_of_date DESC, declared_at DESC LIMIT 1) d ON true
            LEFT JOIN LATERAL (
                SELECT sum(t.amount_minor) AS total, count(*) AS n, max(t.booking_date) AS last_date FROM financial_transaction t
                WHERE t.account_id = a.id AND t.organization_id = a.organization_id AND t.excluded_at IS NULL
                  AND (d.as_of_date IS NULL OR t.booking_date > d.as_of_date)) f ON true
            WHERE a.organization_id = :org AND a.archived_at IS NULL
            ORDER BY a.currency, a.name
            LIMIT 1000
            """.trimIndent(),
        ).param("org", orgId).query { rs, _ ->
            val declared = rs.getObject("balance_minor") as Long?
            val flows = exact(rs.getBigDecimal("flows"))
            AccountBalance(
                rs.getObject(1, UUID::class.java), rs.getString(2), rs.getString(3), rs.getString(4),
                if (declared != null) BalanceBasis.DECLARED_PLUS_FLOWS else BalanceBasis.NONE,
                declared, rs.getDate("as_of_date")?.toLocalDate(), rs.getObject("decl_id", UUID::class.java),
                flows, rs.getLong("n"), declared?.let { add(it, flows) }, rs.getDate("last_date")?.toLocalDate(),
            )
        }.list()
        val totals = rows.groupBy { it.currency }.map { (currency, list) ->
            val known = list.filter { it.estimatedBalanceMinor != null }
            CurrencyTotal(currency, known.fold(0L) { acc, b -> add(acc, b.estimatedBalanceMinor!!) }, known.size, list.size - known.size)
        }
        val archived = jdbc.sql(
            """
            SELECT count(*) FROM financial_account a
            WHERE a.organization_id = :org AND a.archived_at IS NOT NULL
              AND (EXISTS (SELECT 1 FROM balance_declaration d WHERE d.account_id = a.id AND d.organization_id = a.organization_id AND d.withdrawn_at IS NULL)
                   OR EXISTS (SELECT 1 FROM financial_transaction t WHERE t.account_id = a.id AND t.organization_id = a.organization_id AND t.excluded_at IS NULL))
            """.trimIndent(),
        ).param("org", orgId).query(Int::class.java).single()
        return BalanceOverview(accounts = rows, totals = totals, archivedAccountsLeftOut = archived)
    }

    /**
     * Income and expenses of [from]..[to] (booking dates, inclusive), per currency. Excluded operations and both legs
     * of every transfer are left out; a same-currency transfer fee is an expense, shown apart.
     */
    @Transactional(readOnly = true)
    fun overview(orgId: UUID, from: LocalDate?, to: LocalDate?): PersonalOverview {
        guard.require(orgId, Permission.BALANCE_READ)
        val end = to ?: LocalDate.now(ZONE)
        val start = from ?: end.withDayOfMonth(1)
        if (start.isAfter(end)) throw ValidationException("'from' must be before 'to'")
        if (start.plusYears(5).isBefore(end)) throw ValidationException("The period is limited to 5 years", code = "PERIOD_TOO_LONG")
        val flows = jdbc.sql(
            """
            SELECT t.currency,
                   coalesce(sum(t.amount_minor) FILTER (WHERE t.amount_minor > 0), 0) AS income,
                   coalesce(-sum(t.amount_minor) FILTER (WHERE t.amount_minor < 0), 0) AS expenses,
                   count(*) AS n
            FROM financial_transaction t
            WHERE t.organization_id = :org AND t.excluded_at IS NULL AND t.booking_date BETWEEN :from AND :to
              AND NOT EXISTS (SELECT 1 FROM transfer x WHERE x.outgoing_transaction_id = t.id OR x.incoming_transaction_id = t.id)
            GROUP BY t.currency
            """.trimIndent(),
        ).param("org", orgId).param("from", Date.valueOf(start)).param("to", Date.valueOf(end))
            .query { rs, _ -> rs.getString(1) to Triple(exact(rs.getBigDecimal(2)), exact(rs.getBigDecimal(3)), rs.getLong(4)) }.list().toMap()
        // A transfer belongs to the period of its outgoing leg.
        val transfers = jdbc.sql(
            """
            SELECT o.currency, count(*) AS n,
                   coalesce(sum(-o.amount_minor - i.amount_minor) FILTER (WHERE o.currency = i.currency), 0) AS fees
            FROM transfer x
            JOIN financial_transaction o ON o.id = x.outgoing_transaction_id
            JOIN financial_transaction i ON i.id = x.incoming_transaction_id
            WHERE x.organization_id = :org AND x.cancelled_at IS NULL AND o.booking_date BETWEEN :from AND :to
            GROUP BY o.currency
            """.trimIndent(),
        ).param("org", orgId).param("from", Date.valueOf(start)).param("to", Date.valueOf(end))
            .query { rs, _ -> rs.getString(1) to (rs.getLong(2) to exact(rs.getBigDecimal(3))) }.list().toMap()
        val byCurrency = (flows.keys + transfers.keys).sorted().map { currency ->
            val (income, expenses, n) = flows[currency] ?: Triple(0L, 0L, 0L)
            val (count, fees) = transfers[currency] ?: (0L to 0L)
            PersonalFlows(currency, income, expenses, fees, subtract(subtract(income, expenses), fees), n, count)
        }
        val excluded = jdbc.sql("SELECT count(*) FROM financial_transaction WHERE organization_id = :org AND excluded_at IS NOT NULL AND booking_date BETWEEN :from AND :to")
            .param("org", orgId).param("from", Date.valueOf(start)).param("to", Date.valueOf(end)).query(Long::class.java).single()
        val lastImport = jdbc.sql("SELECT max(completed_at) FROM import_job WHERE organization_id = :org AND status IN ('COMPLETED', 'COMPLETED_WITH_ERRORS')")
            .param("org", orgId).query { rs, _ -> rs.getTimestamp(1)?.toInstant() }.list().firstOrNull()
        return PersonalOverview(from = start, to = end, byCurrency = byCurrency, excludedOperations = excluded, lastImportAt = lastImport)
    }

    private fun load(orgId: UUID, id: UUID): BalanceDeclarationView = jdbc.sql("$DECLARATION_SELECT WHERE id = :id AND organization_id = :org")
        .param("id", id).param("org", orgId).query { rs, _ -> map(rs) }.optional().orElseThrow { NotFoundException("Balance declaration not found") }

    private fun map(rs: ResultSet) = BalanceDeclarationView(
        rs.getObject("id", UUID::class.java), rs.getObject("account_id", UUID::class.java), rs.getLong("balance_minor"), rs.getString("currency"),
        rs.getDate("as_of_date").toLocalDate(), rs.getString("note"), rs.getObject("declared_by", UUID::class.java),
        rs.getTimestamp("declared_at").toInstant(), rs.getTimestamp("withdrawn_at") != null, rs.getTimestamp("withdrawn_at")?.toInstant(),
    )

    private fun exact(v: BigDecimal): Long = try { v.longValueExact() } catch (e: ArithmeticException) { throw overflow() }
    private fun add(a: Long, b: Long): Long = try { Math.addExact(a, b) } catch (e: ArithmeticException) { throw overflow() }
    private fun subtract(a: Long, b: Long): Long = try { Math.subtractExact(a, b) } catch (e: ArithmeticException) { throw overflow() }
    private fun overflow() = BusinessRuleException("Aggregate exceeds the supported range", "AGGREGATE_OVERFLOW")

    companion object {
        private val ZONE: ZoneId = ZoneId.of("Africa/Lome")
        private const val DECLARATION_SELECT =
            "SELECT id, account_id, balance_minor, currency, as_of_date, note, declared_by, declared_at, withdrawn_at FROM balance_declaration"
    }
}
