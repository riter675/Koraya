package com.fincore.personal.application

import com.fincore.authorization.AccessGuard
import com.fincore.authorization.Permission
import com.fincore.shared.domain.BusinessRuleException
import com.fincore.shared.domain.ValidationException
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.math.BigDecimal
import java.sql.Date
import java.time.LocalDate
import java.time.YearMonth
import java.time.ZoneId
import java.util.UUID

enum class FlowDirection { IN, OUT }

/** Money of one category in one direction; an uncategorized row has a null [categoryId]. Amounts are positive. */
data class CategoryFlow(
    val categoryId: UUID?, val categoryName: String?, val categoryKind: String?, val direction: FlowDirection,
    val amountMinor: Long, val operations: Long,
)

/** [transferFeesMinor]: fees of the transfers that left this account (same currency only). */
data class AccountFlow(
    val accountId: UUID, val accountName: String, val incomeMinor: Long, val expensesMinor: Long, val transferFeesMinor: Long, val operations: Long,
)

/** One account, one category, one direction. [transferFees] rows carry the account's transfer fees and no category. */
data class AccountCategoryFlow(
    val accountId: UUID, val categoryId: UUID?, val categoryName: String?, val direction: FlowDirection,
    val amountMinor: Long, val operations: Long, val transferFees: Boolean = false,
)

/** [period]: a day (YYYY-MM-DD) or a month (YYYY-MM). Only periods with money are listed. */
data class PeriodFlow(val period: String, val incomeMinor: Long, val expensesMinor: Long, val transferFeesMinor: Long)

data class CurrencyAnalytics(
    val currency: String, val incomeMinor: Long, val expensesMinor: Long, val transferFeesMinor: Long,
    val byCategory: List<CategoryFlow>, val byAccount: List<AccountFlow>, val byAccountCategory: List<AccountCategoryFlow>,
    val byDay: List<PeriodFlow>, val byMonth: List<PeriodFlow>,
)

data class PersonalAnalytics(
    val nature: String = "COUNTED_OPERATIONS_EXCLUDING_TRANSFERS",
    val from: LocalDate, val to: LocalDate,
    val byCurrency: List<CurrencyAnalytics>,
)

/**
 * The breakdowns behind the personal analytics screens (decision D2). The backend is the only source of financial
 * truth: the client draws these figures, it never computes them. The rules are exactly those of the overview, so each
 * breakdown adds up to it: excluded and cancelled rows count nowhere, both legs of every transfer are left out, a
 * same-currency transfer fee is an expense shown apart (in the period and on the account of the outgoing leg), and
 * currencies are never added together. Sums are NUMERIC in the database and folded exactly, or refused.
 */
@Service
class PersonalAnalyticsService(private val jdbc: JdbcClient, private val guard: AccessGuard) {

    private data class Group(
        val currency: String, val accountId: UUID, val accountName: String, val categoryId: UUID?, val categoryName: String?,
        val categoryKind: String?, val day: LocalDate, val direction: FlowDirection, val amount: Long, val count: Long,
    )

    private data class Fee(val currency: String, val accountId: UUID, val accountName: String, val day: LocalDate, val amount: Long, val count: Long)

    @Transactional(readOnly = true)
    fun analytics(orgId: UUID, from: LocalDate?, to: LocalDate?): PersonalAnalytics {
        guard.require(orgId, Permission.BALANCE_READ)
        val end = to ?: LocalDate.now(ZONE)
        val start = from ?: end.withDayOfMonth(1)
        if (start.isAfter(end)) throw ValidationException("'from' must be before 'to'")
        if (start.plusYears(5).isBefore(end)) throw ValidationException("The period is limited to 5 years", code = "PERIOD_TOO_LONG")

        val groups = jdbc.sql(
            """
            SELECT t.currency, t.account_id, a.name AS account_name, t.category_id, c.name AS category_name, c.kind AS category_kind,
                   t.booking_date, t.amount_minor > 0 AS incoming, sum(abs(t.amount_minor::numeric)) AS total, count(*) AS n
            FROM financial_transaction t
            JOIN financial_account a ON a.id = t.account_id
            LEFT JOIN transaction_category c ON c.id = t.category_id
            WHERE t.organization_id = :org AND t.excluded_at IS NULL AND t.booking_date BETWEEN :from AND :to
              AND NOT EXISTS (SELECT 1 FROM transfer x WHERE x.outgoing_transaction_id = t.id OR x.incoming_transaction_id = t.id)
            GROUP BY t.currency, t.account_id, a.name, t.category_id, c.name, c.kind, t.booking_date, t.amount_minor > 0
            LIMIT $MAX_GROUPS
            """.trimIndent(),
        ).param("org", orgId).param("from", Date.valueOf(start)).param("to", Date.valueOf(end)).query { rs, _ ->
            Group(
                rs.getString("currency"), rs.getObject("account_id", UUID::class.java), rs.getString("account_name"),
                rs.getObject("category_id", UUID::class.java), rs.getString("category_name"), rs.getString("category_kind"),
                rs.getDate("booking_date").toLocalDate(), if (rs.getBoolean("incoming")) FlowDirection.IN else FlowDirection.OUT,
                exact(rs.getBigDecimal("total")), rs.getLong("n"),
            )
        }.list()
        if (groups.size >= MAX_GROUPS) throw ValidationException("Too much detail for one request; shorten the period", code = "PERIOD_TOO_LONG")

        // Same rule as the overview: a transfer belongs to the period, and here to the account, of its outgoing leg.
        val fees = jdbc.sql(
            """
            SELECT o.currency, o.account_id, a.name AS account_name, o.booking_date, sum(-o.amount_minor::numeric - i.amount_minor) AS fee, count(*) AS n
            FROM transfer x
            JOIN financial_transaction o ON o.id = x.outgoing_transaction_id
            JOIN financial_transaction i ON i.id = x.incoming_transaction_id
            JOIN financial_account a ON a.id = o.account_id
            WHERE x.organization_id = :org AND x.cancelled_at IS NULL AND o.currency = i.currency AND o.booking_date BETWEEN :from AND :to
            GROUP BY o.currency, o.account_id, a.name, o.booking_date
            HAVING sum(-o.amount_minor::numeric - i.amount_minor) <> 0
            """.trimIndent(),
        ).param("org", orgId).param("from", Date.valueOf(start)).param("to", Date.valueOf(end)).query { rs, _ ->
            Fee(rs.getString("currency"), rs.getObject("account_id", UUID::class.java), rs.getString("account_name"),
                rs.getDate("booking_date").toLocalDate(), exact(rs.getBigDecimal("fee")), rs.getLong("n"))
        }.list()

        val currencies = (groups.map { it.currency } + fees.map { it.currency }).toSortedSet()
        return PersonalAnalytics(from = start, to = end, byCurrency = currencies.map { cur ->
            build(cur, groups.filter { it.currency == cur }, fees.filter { it.currency == cur })
        })
    }

    private fun build(currency: String, groups: List<Group>, fees: List<Fee>): CurrencyAnalytics {
        fun sum(list: List<Group>, dir: FlowDirection) = list.filter { it.direction == dir }.fold(0L) { acc, g -> add(acc, g.amount) }
        fun feeSum(list: List<Fee>) = list.fold(0L) { acc, f -> add(acc, f.amount) }

        val byCategory = groups.groupBy { it.categoryId to it.direction }.map { (key, list) ->
            CategoryFlow(key.first, list.first().categoryName, list.first().categoryKind, key.second,
                list.fold(0L) { acc, g -> add(acc, g.amount) }, list.sumOf { it.count })
        }.sortedWith(compareBy<CategoryFlow> { it.direction }.thenByDescending { it.amountMinor })

        val accounts = (groups.map { it.accountId to it.accountName } + fees.map { it.accountId to it.accountName }).toMap()
        val byAccount = accounts.map { (id, name) ->
            val mine = groups.filter { it.accountId == id }
            AccountFlow(id, name, sum(mine, FlowDirection.IN), sum(mine, FlowDirection.OUT), feeSum(fees.filter { it.accountId == id }), mine.sumOf { it.count })
        }.sortedBy { it.accountName }

        val byAccountCategory = groups.groupBy { Triple(it.accountId, it.categoryId, it.direction) }.map { (key, list) ->
            AccountCategoryFlow(key.first, key.second, list.first().categoryName, key.third, list.fold(0L) { acc, g -> add(acc, g.amount) }, list.sumOf { it.count })
        } + fees.groupBy { it.accountId }.map { (account, list) ->
            AccountCategoryFlow(account, null, null, FlowDirection.OUT, feeSum(list), list.sumOf { it.count }, transferFees = true)
        }

        fun periods(key: (LocalDate) -> String): List<PeriodFlow> {
            val g = groups.groupBy { key(it.day) }
            val f = fees.groupBy { key(it.day) }
            return (g.keys + f.keys).sorted().map { p ->
                val list = g[p].orEmpty()
                PeriodFlow(p, sum(list, FlowDirection.IN), sum(list, FlowDirection.OUT), feeSum(f[p].orEmpty()))
            }
        }

        return CurrencyAnalytics(
            currency, sum(groups, FlowDirection.IN), sum(groups, FlowDirection.OUT), feeSum(fees),
            byCategory, byAccount, byAccountCategory.sortedWith(compareBy({ it.accountId.toString() }, { it.direction }, { -it.amountMinor })),
            periods { it.toString() }, periods { YearMonth.from(it).toString() },
        )
    }

    private fun exact(v: BigDecimal): Long = try { v.longValueExact() } catch (e: ArithmeticException) { throw overflow() }
    private fun add(a: Long, b: Long): Long = try { Math.addExact(a, b) } catch (e: ArithmeticException) { throw overflow() }
    private fun overflow() = BusinessRuleException("Aggregate exceeds the supported range", "AGGREGATE_OVERFLOW")

    companion object {
        private val ZONE: ZoneId = ZoneId.of("Africa/Lome")
        /** Day x account x category x direction groups in one answer; far above a personal space's real use. */
        private const val MAX_GROUPS = 50_000
    }
}
