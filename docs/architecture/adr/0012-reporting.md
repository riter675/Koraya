# ADR-0012 Reports computed on read, labelled, per currency

**Context.** SMEs need a cash-flow view, spending and revenue by category, and the state of reconciliation, plus
spreadsheet exports. The data is imported and unverified (ADR-0002); presenting sums as "balances" or adding
amounts in different currencies would mislead. Totals must match the registry exactly.

**Decision.**
* **Computed on read, no stored aggregates.** Four read-only reports under `/organizations/{orgId}/reports`:
  `cash-flow` (DAY / WEEK / MONTH buckets, empty periods included), `expenses-by-category` (basis
  `IMPORTED_DEBITS` or `APPROVED_EXPENSES`), `revenue-by-category` (imported credits) and `reconciliation`
  (per account: reconciled/unreconciled counts and amounts, pending proposals, open exceptions by type, rate).
  Each report runs in one `REPEATABLE READ` read-only transaction, so its figures come from a single snapshot.
* **Labelled.** Every response carries `nature` (`IMPORTED_FLOWS_NOT_A_VERIFIED_BALANCE`,
  `RECORDED_EXPENSES_NOT_AUDITED` or `RECONCILIATION_STATE_AT_GENERATION_TIME`) and `generatedAt`. Exports repeat it in
  the `X-Report-Nature` header and, for XLSX, in an `About` sheet with a plain-language notice.
* **Exact and separated by currency.** Integer minor units; `SUM(bigint)` is read as `NUMERIC` and converted exactly;
  Kotlin totals use overflow-checked addition (`AGGREGATE_OVERFLOW`). Amounts in different currencies are never
  added. Shares are basis points rounded half-up (lines may not add to exactly 10 000).
* **No double counting.** INTERNAL_BOOKS accounts mirror bank flows, so flow reports exclude them unless
  `includeInternalBooks=true` or the `accountId` filter names one. The reconciliation report always includes both
  sides.
* **Bounded.** `from` and `to` are required; at most 366 days for DAY buckets, 3 × 366 for WEEK, 1 827 (5 years)
  otherwise. Bucket boundaries use `date_trunc` on `timestamp` (not `timestamptz`), independent of the session
  time zone; ISO weeks start on Monday and the first/last buckets are clipped to the requested range.
* **Export is a separate permission** (`REPORT_EXPORT`: Owner, Administrator, Finance Manager, Accountant, Auditor).
  Viewers can read reports but not download them. Each export is audited (`report.exported`, format, period, rows)
  before the first byte is written. CSV neutralises formula prefixes (CWE-1236); XLSX writes text as string cells,
  never formulas.

**Consequences.** Totals always agree with `transactions/summary` and the registry filters (tested). Cost grows with
the number of transactions in the period; it has not been measured, and the composite indexes on
`(organization_id, booking_date)` are the only support. If that becomes too slow, the escape hatch is a
materialised daily aggregate refreshed by the outbox, at the price of staleness that would then have to be shown.
XLSX numbers are IEEE doubles: integers stay exact up to 2^53 minor units; the CSV keeps every digit.
