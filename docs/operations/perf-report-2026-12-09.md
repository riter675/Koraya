# Performance measurements

Seeded 1000002 transactions (2 organizations × 500000) and 140000 reconciliation matches in 134,8 s. PostgreSQL 17.12 (Testcontainers, default settings), JDK 21.0.13.1, 12 CPUs.

## Latency (in-process, ms)

| Operation | Path | p50 | p95 | max |
|---|---|---|---|---|
| List, first page | `transactions?size=50` | 67,2 | 88,8 | 90,6 |
| List, date range + category | `transactions?from=2025-03-01&to=2025-03-31&uncategorized=true&size=50` | 17,1 | 19,2 | 19,6 |
| List, page 200 | `transactions?page=200&size=50` | 148,4 | 167,2 | 171,2 |
| Text search | `transactions?q=client%2012345&size=50` | 107,0 | 110,5 | 111,4 |
| Summary, one year | `transactions/summary?from=2025-01-01&to=2025-12-31` | 93,4 | 99,0 | 99,9 |
| Cash flow, monthly, one year | `reports/cash-flow?from=2025-01-01&to=2025-12-31&granularity=MONTH` | 81,1 | 86,3 | 90,8 |
| Cash flow, daily, one year | `reports/cash-flow?from=2025-01-01&to=2025-12-31&granularity=DAY` | 84,0 | 87,2 | 89,6 |
| Expenses by category, one year | `reports/expenses-by-category?from=2025-01-01&to=2025-12-31` | 90,6 | 99,0 | 100,8 |
| Reconciliation report | `reports/reconciliation?from=2025-01-01&to=2025-12-31` | 315,2 | 329,2 | 337,0 |

## Concurrency

400 mixed reads (list, monthly summary, yearly cash flow) with 16 workers: 7,4 s, 54 req/s, statuses {200=400}.

## Query plans (as role fincore_app, RLS active)

### List page (count)

```sql
SELECT count(*) FROM financial_transaction t JOIN financial_account a ON a.id = t.account_id WHERE t.organization_id = 'f206de4b-608c-4377-a59a-f719934bc6fb'
```

```
Finalize Aggregate  (cost=40630.88..40630.89 rows=1 width=8) (actual time=91.029..98.626 rows=1 loops=1)
  Buffers: shared hit=14731 read=18670
  ->  Gather  (cost=40630.66..40630.87 rows=2 width=8) (actual time=90.837..98.620 rows=3 loops=1)
        Workers Planned: 2
        Workers Launched: 2
        Buffers: shared hit=14731 read=18670
        ->  Partial Aggregate  (cost=39630.66..39630.67 rows=1 width=8) (actual time=75.807..75.808 rows=1 loops=3)
              Buffers: shared hit=14731 read=18670
              ->  Result  (cost=8.19..39107.96 rows=209082 width=0) (actual time=16.602..69.396 rows=166667 loops=3)
                    One-Time Filter: ((NULLIF(current_setting('app.org_id'::text, true), ''::text))::uuid = 'f206de4b-608c-4377-a59a-f719934bc6fb'::uuid)
                    Buffers: shared hit=14731 read=18670
                    ->  Hash Join  (cost=8.19..39107.96 rows=209082 width=0) (actual time=16.595..59.318 rows=166667 loops=3)
                          Hash Cond: (t.account_id = a.id)
                          Buffers: shared hit=14731 read=18670
                          ->  Parallel Seq Scan on financial_transaction t  (cost=0.00..38539.30 rows=209082 width=16) (actual time=16.348..38.841 rows=166667 loops=3)
                                Filter: (organization_id = 'f206de4b-608c-4377-a59a-f719934bc6fb'::uuid)
                                Rows Removed by Filter: 166667
                                Buffers: shared hit=14661 read=18670
                          ->  Hash  (cost=8.16..8.16 rows=1 width=16) (actual time=0.044..0.044 rows=2 loops=3)
                                Buckets: 1024  Batches: 1  Memory Usage: 9kB
                                Buffers: shared hit=8
                                ->  Index Only Scan using financial_account_organization_id_id_key on financial_account a  (cost=0.14..8.16 rows=1 width=16) (actual time=0.033..0.034 rows=2 loops=3)
                                      Index Cond: (organization_id = 'f206de4b-608c-4377-a59a-f719934bc6fb'::uuid)
                                      Heap Fetches: 6
                                      Buffers: shared hit=8
Planning Time: 0.200 ms
Execution Time: 98.716 ms
```

### List page (rows)

```sql
SELECT t.* FROM financial_transaction t JOIN financial_account a ON a.id = t.account_id WHERE t.organization_id = 'f206de4b-608c-4377-a59a-f719934bc6fb' ORDER BY t.booking_date DESC, t.id LIMIT 50
```

```
Limit  (cost=0.58..15.61 rows=50 width=965) (actual time=0.047..0.112 rows=50 loops=1)
  Buffers: shared hit=55
  ->  Result  (cost=0.58..150774.11 rows=501797 width=965) (actual time=0.046..0.108 rows=50 loops=1)
        One-Time Filter: ((NULLIF(current_setting('app.org_id'::text, true), ''::text))::uuid = 'f206de4b-608c-4377-a59a-f719934bc6fb'::uuid)
        Buffers: shared hit=55
        ->  Nested Loop  (cost=0.58..150774.11 rows=501797 width=965) (actual time=0.042..0.100 rows=50 loops=1)
              Join Filter: (a.id = t.account_id)
              Rows Removed by Join Filter: 50
              Buffers: shared hit=55
              ->  Index Scan using financial_transaction_org_date_idx on financial_transaction t  (cost=0.42..143238.97 rows=501797 width=965) (actual time=0.022..0.061 rows=50 loops=1)
                    Index Cond: (organization_id = 'f206de4b-608c-4377-a59a-f719934bc6fb'::uuid)
                    Buffers: shared hit=53
              ->  Materialize  (cost=0.14..8.17 rows=1 width=16) (actual time=0.000..0.000 rows=2 loops=50)
                    Buffers: shared hit=2
                    ->  Index Only Scan using financial_account_organization_id_id_key on financial_account a  (cost=0.14..8.16 rows=1 width=16) (actual time=0.016..0.017 rows=2 loops=1)
                          Index Cond: (organization_id = 'f206de4b-608c-4377-a59a-f719934bc6fb'::uuid)
                          Heap Fetches: 2
                          Buffers: shared hit=2
Planning Time: 0.223 ms
Execution Time: 0.175 ms
```

### Date range, uncategorized

```sql
SELECT t.id FROM financial_transaction t JOIN financial_account a ON a.id = t.account_id WHERE t.organization_id = 'f206de4b-608c-4377-a59a-f719934bc6fb' AND t.booking_date BETWEEN '2025-03-01' AND '2025-03-31' AND t.category_id IS NULL ORDER BY t.booking_date DESC, t.id LIMIT 50
```

```
Limit  (cost=0.58..1793.43 rows=50 width=20) (actual time=0.060..0.471 rows=50 loops=1)
  Buffers: shared hit=580 read=1
  ->  Result  (cost=0.58..41845.55 rows=1167 width=20) (actual time=0.060..0.468 rows=50 loops=1)
        One-Time Filter: ((NULLIF(current_setting('app.org_id'::text, true), ''::text))::uuid = 'f206de4b-608c-4377-a59a-f719934bc6fb'::uuid)
        Buffers: shared hit=580 read=1
        ->  Nested Loop  (cost=0.58..41845.55 rows=1167 width=20) (actual time=0.056..0.461 rows=50 loops=1)
              Join Filter: (a.id = t.account_id)
              Rows Removed by Join Filter: 13
              Buffers: shared hit=580 read=1
              ->  Index Scan using financial_transaction_org_date_idx on financial_transaction t  (cost=0.42..41819.87 rows=1167 width=36) (actual time=0.042..0.436 rows=50 loops=1)
                    Index Cond: ((organization_id = 'f206de4b-608c-4377-a59a-f719934bc6fb'::uuid) AND (booking_date >= '2025-03-01'::date) AND (booking_date <= '2025-03-31'::date))
                    Filter: (category_id IS NULL)
                    Rows Removed by Filter: 523
                    Buffers: shared hit=578 read=1
              ->  Materialize  (cost=0.14..8.17 rows=1 width=16) (actual time=0.000..0.000 rows=1 loops=50)
                    Buffers: shared hit=2
                    ->  Index Only Scan using financial_account_organization_id_id_key on financial_account a  (cost=0.14..8.16 rows=1 width=16) (actual time=0.012..0.013 rows=2 loops=1)
                          Index Cond: (organization_id = 'f206de4b-608c-4377-a59a-f719934bc6fb'::uuid)
                          Heap Fetches: 2
                          Buffers: shared hit=2
Planning Time: 0.192 ms
Execution Time: 0.518 ms
```

### Text search (direct ILIKE, before V10)

```sql
SELECT t.id FROM financial_transaction t JOIN financial_account a ON a.id = t.account_id WHERE t.organization_id = 'f206de4b-608c-4377-a59a-f719934bc6fb' AND t.description ILIKE '%client 12345%' ORDER BY t.booking_date DESC, t.id LIMIT 50
```

```
Limit  (cost=40589.69..40594.59 rows=42 width=20) (actual time=145.971..153.560 rows=25 loops=1)
  Buffers: shared hit=14861 read=18574
  ->  Gather Merge  (cost=40589.69..40594.59 rows=42 width=20) (actual time=145.970..153.557 rows=25 loops=1)
        Workers Planned: 2
        Workers Launched: 2
        Buffers: shared hit=14861 read=18574
        ->  Sort  (cost=39589.67..39589.72 rows=21 width=20) (actual time=132.639..132.641 rows=8 loops=3)
              Sort Key: t.booking_date DESC, t.id
              Sort Method: quicksort  Memory: 25kB
              Buffers: shared hit=14861 read=18574
              Worker 0:  Sort Method: quicksort  Memory: 25kB
              Worker 1:  Sort Method: quicksort  Memory: 26kB
              ->  Result  (cost=8.19..39589.21 rows=21 width=20) (actual time=35.708..132.557 rows=8 loops=3)
                    One-Time Filter: ((NULLIF(current_setting('app.org_id'::text, true), ''::text))::uuid = 'f206de4b-608c-4377-a59a-f719934bc6fb'::uuid)
                    Buffers: shared hit=14827 read=18574
                    ->  Hash Join  (cost=8.19..39589.21 rows=21 width=20) (actual time=35.702..132.543 rows=8 loops=3)
                          Hash Cond: (t.account_id = a.id)
                          Buffers: shared hit=14827 read=18574
                          ->  Parallel Seq Scan on financial_transaction t  (cost=0.00..39580.96 rows=21 width=36) (actual time=35.488..132.308 rows=8 loops=3)
                                Filter: ((organization_id = 'f206de4b-608c-4377-a59a-f719934bc6fb'::uuid) AND ((description)::text ~~* '%client 12345%'::text))
                                Rows Removed by Filter: 333326
                                Buffers: shared hit=14757 read=18574
                          ->  Hash  (cost=8.16..8.16 rows=1 width=16) (actual time=0.039..0.040 rows=2 loops=3)
                                Buckets: 1024  Batches: 1  Memory Usage: 9kB
                                Buffers: shared hit=8
                                ->  Index Only Scan using financial_account_organization_id_id_key on financial_account a  (cost=0.14..8.16 rows=1 width=16) (actual time=0.031..0.031 rows=2 loops=3)
                                      Index Cond: (organization_id = 'f206de4b-608c-4377-a59a-f719934bc6fb'::uuid)
                                      Heap Fetches: 6
                                      Buffers: shared hit=8
Planning Time: 0.175 ms
Execution Time: 153.637 ms
```

### Text search through transaction_ids_matching (V10)

```sql
SELECT t.id FROM financial_transaction t JOIN financial_account a ON a.id = t.account_id WHERE t.organization_id = 'f206de4b-608c-4377-a59a-f719934bc6fb' AND t.id IN (SELECT transaction_ids_matching('%client 12345%')) ORDER BY t.booking_date DESC, t.id LIMIT 50
```

```
Limit  (cost=44.99..45.12 rows=50 width=20) (actual time=57.576..57.579 rows=25 loops=1)
  Buffers: shared hit=1045 read=953
  ->  Sort  (cost=44.99..46.25 rows=502 width=20) (actual time=57.575..57.577 rows=25 loops=1)
        Sort Key: t.booking_date DESC, t.id
        Sort Method: quicksort  Memory: 26kB
        Buffers: shared hit=1045 read=953
        ->  Result  (cost=8.35..28.32 rows=502 width=20) (actual time=57.350..57.567 rows=25 loops=1)
              One-Time Filter: ((NULLIF(current_setting('app.org_id'::text, true), ''::text))::uuid = 'f206de4b-608c-4377-a59a-f719934bc6fb'::uuid)
              Buffers: shared hit=1045 read=953
              ->  Nested Loop  (cost=8.35..28.32 rows=502 width=20) (actual time=57.346..57.561 rows=25 loops=1)
                    Join Filter: (a.id = t.account_id)
                    Rows Removed by Join Filter: 25
                    Buffers: shared hit=1045 read=953
                    ->  Nested Loop  (cost=7.91..19.93 rows=1 width=32) (actual time=57.307..57.322 rows=50 loops=1)
                          Buffers: shared hit=887 read=911
                          ->  Index Only Scan using financial_account_organization_id_id_key on financial_account a  (cost=0.14..8.16 rows=1 width=16) (actual time=0.017..0.020 rows=2 loops=1)
                                Index Cond: (organization_id = 'f206de4b-608c-4377-a59a-f719934bc6fb'::uuid)
                                Heap Fetches: 2
                                Buffers: shared hit=2
                          ->  HashAggregate  (cost=7.77..9.77 rows=200 width=16) (actual time=28.644..28.648 rows=25 loops=2)
                                Group Key: transaction_ids_matching('%client 12345%'::text)
                                Batches: 1  Memory Usage: 40kB
                                Buffers: shared hit=885 read=911
                                ->  ProjectSet  (cost=0.00..5.27 rows=1000 width=16) (actual time=56.934..57.279 rows=25 loops=1)
                                      Buffers: shared hit=885 read=911
                                      ->  Result  (cost=0.00..0.01 rows=1 width=0) (actual time=0.000..0.001 rows=1 loops=1)
                    ->  Index Scan using financial_transaction_pkey on financial_transaction t  (cost=0.42..8.37 rows=1 width=36) (actual time=0.004..0.004 rows=1 loops=50)
                          Index Cond: (id = (transaction_ids_matching('%client 12345%'::text)))
                          Filter: (organization_id = 'f206de4b-608c-4377-a59a-f719934bc6fb'::uuid)
                          Buffers: shared hit=158 read=42
Planning Time: 0.266 ms
Execution Time: 57.677 ms
```

### Text search, owner role (no RLS) for comparison

```sql
SELECT t.id FROM financial_transaction t JOIN financial_account a ON a.id = t.account_id WHERE t.organization_id = 'f206de4b-608c-4377-a59a-f719934bc6fb' AND t.description ILIKE '%client 12345%' ORDER BY t.booking_date DESC, t.id LIMIT 50
```

```
Limit  (cost=708.71..708.83 rows=50 width=20) (actual time=53.125..53.129 rows=25 loops=1)
  Buffers: shared hit=1796 read=1
  ->  Sort  (cost=708.71..708.83 rows=50 width=20) (actual time=53.124..53.126 rows=25 loops=1)
        Sort Key: t.booking_date DESC, t.id
        Sort Method: quicksort  Memory: 26kB
        Buffers: shared hit=1796 read=1
        ->  Nested Loop  (cost=315.62..707.30 rows=50 width=20) (actual time=53.024..53.118 rows=25 loops=1)
              Buffers: shared hit=1796 read=1
              ->  Bitmap Heap Scan on financial_transaction t  (cost=315.46..700.53 rows=50 width=36) (actual time=52.995..53.080 rows=25 loops=1)
                    Recheck Cond: ((description)::text ~~* '%client 12345%'::text)
                    Rows Removed by Index Recheck: 20
                    Filter: (organization_id = 'f206de4b-608c-4377-a59a-f719934bc6fb'::uuid)
                    Rows Removed by Filter: 25
                    Heap Blocks: exact=52
                    Buffers: shared hit=1795
                    ->  Bitmap Index Scan on financial_transaction_desc_trgm_idx  (cost=0.00..315.45 rows=100 width=0) (actual time=52.975..52.975 rows=70 loops=1)
                          Index Cond: ((description)::text ~~* '%client 12345%'::text)
                          Buffers: shared hit=1743
              ->  Memoize  (cost=0.15..1.13 rows=1 width=16) (actual time=0.001..0.001 rows=1 loops=25)
                    Cache Key: t.account_id
                    Cache Mode: logical
                    Hits: 24  Misses: 1  Evictions: 0  Overflows: 0  Memory Usage: 1kB
                    Buffers: shared hit=1 read=1
                    ->  Index Only Scan using financial_account_pkey on financial_account a  (cost=0.14..1.12 rows=1 width=16) (actual time=0.024..0.024 rows=1 loops=1)
                          Index Cond: (id = t.account_id)
                          Heap Fetches: 1
                          Buffers: shared hit=1 read=1
Planning:
  Buffers: shared hit=2 read=2
Planning Time: 0.306 ms
Execution Time: 53.276 ms
```

### Reconciliation status per account, one year (set + hash join)

```sql
SELECT t.account_id, count(*) FILTER (WHERE st.reconciled), count(*) FILTER (WHERE st.pending)
FROM financial_transaction t
LEFT JOIN (
    SELECT tx, bool_or(status = 'CONFIRMED') AS reconciled, bool_or(status = 'PROPOSED') AS pending
    FROM (SELECT statement_transaction_id AS tx, status FROM reconciliation_match WHERE organization_id = 'f206de4b-608c-4377-a59a-f719934bc6fb' AND status IN ('CONFIRMED', 'PROPOSED')
          UNION ALL
          SELECT book_transaction_id, status FROM reconciliation_match WHERE organization_id = 'f206de4b-608c-4377-a59a-f719934bc6fb' AND status IN ('CONFIRMED', 'PROPOSED')) x
    GROUP BY tx
) st ON st.tx = t.id
WHERE t.organization_id = 'f206de4b-608c-4377-a59a-f719934bc6fb' AND t.booking_date BETWEEN '2025-01-01' AND '2025-12-31'
GROUP BY t.account_id
```

```
Finalize GroupAggregate  (cost=53615.96..53617.00 rows=4 width=32) (actual time=272.598..279.083 rows=2 loops=1)
  Group Key: t.account_id
  Buffers: shared hit=20782 read=21495, temp read=5004 written=6054
  ->  Gather Merge  (cost=53615.96..53616.90 rows=8 width=32) (actual time=272.593..279.077 rows=6 loops=1)
        Workers Planned: 2
        Workers Launched: 2
        Buffers: shared hit=20782 read=21495, temp read=5004 written=6054
        ->  Sort  (cost=52615.94..52615.95 rows=4 width=32) (actual time=257.210..257.215 rows=2 loops=3)
              Sort Key: t.account_id
              Sort Method: quicksort  Memory: 25kB
              Buffers: shared hit=20782 read=21495, temp read=5004 written=6054
              Worker 0:  Sort Method: quicksort  Memory: 25kB
              Worker 1:  Sort Method: quicksort  Memory: 25kB
              ->  Partial HashAggregate  (cost=52615.86..52615.90 rows=4 width=32) (actual time=257.167..257.173 rows=2 loops=3)
                    Group Key: t.account_id
                    Batches: 1  Memory Usage: 24kB
                    Buffers: shared hit=20766 read=21495, temp read=5004 written=6054
                    Worker 0:  Batches: 1  Memory Usage: 24kB
                    Worker 1:  Batches: 1  Memory Usage: 24kB
                    ->  Result  (cost=11261.95..52074.16 rows=72226 width=18) (actual time=184.556..250.993 rows=57112 loops=3)
                          One-Time Filter: ((NULLIF(current_setting('app.org_id'::text, true), ''::text))::uuid = 'f206de4b-608c-4377-a59a-f719934bc6fb'::uuid)
                          Buffers: shared hit=20766 read=21495, temp read=5004 written=6054
                          ->  Hash Left Join  (cost=11261.95..52074.16 rows=72226 width=18) (actual time=184.550..247.283 rows=57112 loops=3)
                                Hash Cond: (t.id = st.tx)
                                Buffers: shared hit=20766 read=21495, temp read=5004 written=6054
                                ->  Parallel Seq Scan on financial_transaction t  (cost=0.00..40622.62 rows=72226 width=32) (actual time=14.190..35.756 rows=57112 loops=3)
                                      Filter: ((booking_date >= '2025-01-01'::date) AND (booking_date <= '2025-12-31'::date) AND (organization_id = 'f206de4b-608c-4377-a59a-f719934bc6fb'::uuid))
                                      Rows Removed by Filter: 276222
                                      Buffers: shared hit=13604 read=19727
                                ->  Hash  (cost=11259.44..11259.44 rows=200 width=18) (actual time=170.340..170.344 rows=140000 loops=3)
                                      Buckets: 262144 (originally 1024)  Batches: 2 (originally 1)  Memory Usage: 6401kB
                                      Buffers: shared hit=7162 read=1768, temp read=1314 written=3336
                                      ->  Subquery Scan on st  (cost=11255.44..11259.44 rows=200 width=18) (actual time=87.132..139.029 rows=140000 loops=3)
                                            Buffers: shared hit=7162 read=1768, temp read=1314 written=2364
                                            ->  HashAggregate  (cost=11255.44..11257.44 rows=200 width=18) (actual time=87.131..130.389 rows=140000 loops=3)
                                                  Group Key: reconciliation_match.statement_transaction_id
                                                  Batches: 5  Memory Usage: 8257kB  Disk Usage: 3744kB
                                                  Buffers: shared hit=7162 read=1768, temp read=1314 written=2364
                                                  Worker 0:  Batches: 5  Memory Usage: 8257kB  Disk Usage: 3744kB
                                                  Worker 1:  Batches: 5  Memory Usage: 8257kB  Disk Usage: 3744kB
                                                  ->  Append  (cost=795.31..9736.66 rows=121502 width=25) (actual time=1.689..38.889 rows=140000 loops=3)
                                                        Buffers: shared hit=7162 read=1768
                                                        ->  Result  (cost=795.31..4564.58 rows=60751 width=25) (actual time=1.689..18.928 rows=70000 loops=3)
                                                              One-Time Filter: ((NULLIF(current_setting('app.org_id'::text, true), ''::text))::uuid = 'f206de4b-608c-4377-a59a-f719934bc6fb'::uuid)
                                                              Buffers: shared hit=2698 read=1768
                                                              ->  Bitmap Heap Scan on reconciliation_match  (cost=795.31..4564.58 rows=60751 width=25) (actual time=1.683..12.662 rows=70000 loops=3)
                                                                    Recheck Cond: ((organization_id = 'f206de4b-608c-4377-a59a-f719934bc6fb'::uuid) AND ((status)::text = ANY ('{CONFIRMED,PROPOSED}'::text[])))
                                                                    Heap Blocks: exact=1429
                                                                    Buffers: shared hit=2698 read=1768
                                                                    ->  Bitmap Index Scan on reconciliation_match_org_status_idx  (cost=0.00..780.11 rows=60751 width=0) (actual time=1.546..1.546 rows=70000 loops=3)
                                                                          Index Cond: ((organization_id = 'f206de4b-608c-4377-a59a-f719934bc6fb'::uuid) AND ((status)::text = ANY ('{CONFIRMED,PROPOSED}'::text[])))
                                                                          Buffers: shared hit=112 read=67
                                                        ->  Result  (cost=795.31..4564.58 rows=60751 width=25) (actual time=1.505..13.208 rows=70000 loops=3)
                                                              One-Time Filter: ((NULLIF(current_setting('app.org_id'::text, true), ''::text))::uuid = 'f206de4b-608c-4377-a59a-f719934bc6fb'::uuid)
                                                              Buffers: shared hit=4464
                                                              ->  Bitmap Heap Scan on reconciliation_match reconciliation_match_1  (cost=795.31..4564.58 rows=60751 width=25) (actual time=1.498..6.803 rows=70000 loops=3)
                                                                    Recheck Cond: ((organization_id = 'f206de4b-608c-4377-a59a-f719934bc6fb'::uuid) AND ((status)::text = ANY ('{CONFIRMED,PROPOSED}'::text[])))
                                                                    Heap Blocks: exact=1429
                                                                    Buffers: shared hit=4464
                                                                    ->  Bitmap Index Scan on reconciliation_match_org_status_idx  (cost=0.00..780.11 rows=60751 width=0) (actual time=1.371..1.371 rows=70000 loops=3)
                                                                          Index Cond: ((organization_id = 'f206de4b-608c-4377-a59a-f719934bc6fb'::uuid) AND ((status)::text = ANY ('{CONFIRMED,PROPOSED}'::text[])))
                                                                          Buffers: shared hit=177
Planning Time: 0.386 ms
Execution Time: 280.375 ms
```

### Yearly summary

```sql
SELECT t.currency, count(*), sum(t.amount_minor) FROM financial_transaction t JOIN financial_account a ON a.id = t.account_id WHERE t.organization_id = 'f206de4b-608c-4377-a59a-f719934bc6fb' AND t.booking_date BETWEEN '2025-01-01' AND '2025-12-31' GROUP BY t.currency
```

```
HashAggregate  (cost=38334.60..38334.61 rows=1 width=44) (actual time=79.286..79.288 rows=1 loops=1)
  Group Key: t.currency
  Batches: 1  Memory Usage: 24kB
  Buffers: shared hit=12003 read=430
  ->  Result  (cost=1534.93..37034.53 rows=173343 width=12) (actual time=2.508..57.625 rows=171336 loops=1)
        One-Time Filter: ((NULLIF(current_setting('app.org_id'::text, true), ''::text))::uuid = 'f206de4b-608c-4377-a59a-f719934bc6fb'::uuid)
        Buffers: shared hit=12003 read=430
        ->  Nested Loop  (cost=1534.93..37034.53 rows=173343 width=12) (actual time=2.503..47.574 rows=171336 loops=1)
              Buffers: shared hit=12003 read=430
              ->  Index Only Scan using financial_account_organization_id_id_key on financial_account a  (cost=0.14..8.16 rows=1 width=16) (actual time=0.016..0.020 rows=2 loops=1)
                    Index Cond: (organization_id = 'f206de4b-608c-4377-a59a-f719934bc6fb'::uuid)
                    Heap Fetches: 2
                    Buffers: shared hit=2
              ->  Bitmap Heap Scan on financial_transaction t  (cost=1534.77..36592.99 rows=43336 width=28) (actual time=3.746..15.865 rows=85668 loops=2)
                    Recheck Cond: ((a.id = account_id) AND (booking_date >= '2025-01-01'::date) AND (booking_date <= '2025-12-31'::date))
                    Filter: (organization_id = 'f206de4b-608c-4377-a59a-f719934bc6fb'::uuid)
                    Heap Blocks: exact=12214
                    Buffers: shared hit=12001 read=430
                    ->  Bitmap Index Scan on financial_transaction_account_date_idx  (cost=0.00..1523.94 rows=86361 width=0) (actual time=3.140..3.141 rows=85668 loops=2)
                          Index Cond: ((account_id = a.id) AND (booking_date >= '2025-01-01'::date) AND (booking_date <= '2025-12-31'::date))
                          Buffers: shared hit=20 read=197
Planning Time: 0.222 ms
Execution Time: 79.433 ms
```

### Unfiltered query relying on RLS only

```sql
SELECT count(*) FROM financial_transaction WHERE booking_date BETWEEN '2025-01-01' AND '2025-01-31'
```

```
Aggregate  (cost=884.33..884.34 rows=1 width=8) (actual time=2.099..2.100 rows=1 loops=1)
  Buffers: shared hit=1 read=122
  ->  Index Only Scan using financial_transaction_org_date_idx on financial_transaction  (cost=0.43..847.54 rows=14716 width=0) (actual time=0.073..1.516 rows=14570 loops=1)
        Index Cond: ((organization_id = (NULLIF(current_setting('app.org_id'::text, true), ''::text))::uuid) AND (booking_date >= '2025-01-01'::date) AND (booking_date <= '2025-01-31'::date))
        Heap Fetches: 0
        Buffers: shared hit=1 read=122
Planning Time: 0.111 ms
Execution Time: 2.130 ms
```

