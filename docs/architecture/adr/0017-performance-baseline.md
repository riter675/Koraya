# ADR-0017 Performance measured on synthetic volume

**Context.** The specification requires measured performance, not assumptions. RLS (ADR-0014) could change plans.

**Decision.** A tagged test (`PerformanceIT`, `./gradlew perfTest`) seeds 1 M transactions and 140 k matches,
records `EXPLAIN (ANALYZE, BUFFERS)` as the tenant role and in-process latencies. It is a measurement, not a gate:
it fails only on errors, never on timings, because timings on a developer laptop are not stable enough to gate a
build. Results and fixes are in `docs/operations/performance.md`.

**Consequences.** Two hot spots were found and fixed (reconciliation report 8× faster, text search under RLS 8×
faster through a tenant-bound `SECURITY DEFINER` function). Remaining costs (list counts, OFFSET paging) are
documented. No HTTP load test has been executed yet; a k6 script is provided.
