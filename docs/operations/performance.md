# Performance

Measured, not estimated. Raw output: [perf-report-2026-12-09.md](perf-report-2026-12-09.md) (plans with
`EXPLAIN (ANALYZE, BUFFERS)` as the RLS tenant role). Reproduce with `./gradlew perfTest [-Pperf.rows=500000]`
(report in `build/perf/report.md`, about 4 minutes; excluded from `./gradlew build`).

## Setup and limits of the measurement

- 1 000 002 synthetic transactions (2 organizations × 500 000, three years) and 140 000 reconciliation matches,
  PostgreSQL 17.12 in Testcontainers with **default settings** (no tuning), JDK 21, 12 CPUs, Windows laptop.
- Latencies are **server-side through MockMvc**: no network, TLS, proxy or serialization over a socket. Each figure
  is 30 sequential calls after 3 warm-up calls. These are a regression baseline, not capacity figures.
- No HTTP load test has been run. `perf/k6/read-mix.js` is written for a running stack but was **not executed**
  (k6 not installed). Production sizing needs it, on production-like hardware.

## Results (p50 / p95, ms)

| Operation | Before fixes | After fixes |
|---|---|---|
| List, first page (50 rows + total count) | 66 / 76 | 67 / 89 |
| List, one month + uncategorized | 16 / 17 | 17 / 19 |
| List, page 200 (OFFSET 10 000) | 146 / 156 | 148 / 167 |
| Text search `q=client 12345` | **907 / 934** | **107 / 111** |
| Summary, one year | 67 / 71 | 93 / 99 |
| Cash flow, one year, monthly / daily | 102 / 109 · 104 / 111 | 81 / 86 · 84 / 87 |
| Expenses by category, one year | 112 / 118 | 91 / 99 |
| Reconciliation report, one year | **2 582 / 2 885** | **315 / 329** |

Concurrency: 400 mixed reads with 16 workers ran at 53–54 req/s, all 200. Run-to-run variation is about ±20 %
(e.g. the summary moved from 67 to 93 ms without a code change touching it).

## Findings and what was done

1. **Reconciliation report: 2.6 s → 0.3 s.** It evaluated two correlated `EXISTS (… OR …)` per transaction
   (~170 000 executions). Now the match status is computed once per organization as a set (`UNION ALL` of both
   sides, `bool_or`) and hash-joined. Same results (`ReportsIT` unchanged and green).
2. **Text search ignored its trigram index under RLS: 907 ms → 107 ms.** `ILIKE` is not `LEAKPROOF`, so PostgreSQL
   will not evaluate it inside an index scan on a table with an active policy. V10 adds
   `transaction_ids_matching(pattern)`, a `SECURITY DEFINER` function that takes the tenant from the same session
   setting as the policies (nothing without a tenant; tested in `RowLevelSecurityIT`). Plan: 154 → 58 ms, the
   same as without RLS (53 ms).
3. RLS itself: tenant plans keep using `(organization_id, …)` indexes; `app_current_org()` is `STABLE` and is
   evaluated once (`One-Time Filter`). A query with no tenant predicate still uses the tenant index (2 ms).

## Known costs not fixed (next steps)

- **Total count on every list page** (~70–100 ms at 500 000 rows, parallel sequential scan). Options: cap the count
  (e.g. "10 000+"), or return it only on request.
- **OFFSET pagination** grows with the page number (page 200: ~150 ms). Keyset pagination on
  `(booking_date, id)` would keep it flat.
- The transaction list filter `reconciliation=RECONCILED|UNRECONCILED` still uses the per-row `EXISTS … OR …`
  form; fine with a page limit, slow for its count at this volume. Not measured.
- Yearly aggregates (summary, cash flow, categories) read ~170 000 rows each: 80–100 ms. Pre-aggregation per day
  would be the next step if multi-year ranges become common.
