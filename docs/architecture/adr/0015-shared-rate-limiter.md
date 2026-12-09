# ADR-0015 Rate limiter shared through PostgreSQL

**Status.** Accepted. Supersedes ADR-0005.

**Context.** The in-memory limiter (ADR-0005) multiplied limits by the number of instances and reset on restart.
Phase 9 added per-API-key limits, and the `api` bucket for user sessions was configured but never applied.

**Decision.**
- Fixed windows (default 60 s) aligned on multiples of the window length, keyed by `bucket|subject`.
- Default store `postgres`: an `UNLOGGED` table `rate_limit_window(bucket_key, window_start, hits, expires_at)`
  and one `INSERT … ON CONFLICT DO UPDATE SET hits = hits + 1 RETURNING hits` per check, in its own
  `REQUIRES_NEW` transaction so a rolled-back request never erases a hit. Expired rows are deleted every
  1000 checks. `fincore.rate-limit.store=memory` keeps the per-process store for single-instance use.
- The security filter now applies `api` (600/min per user) to every session call and the per-key limit to API keys.
- No Redis: it would add a stateful dependency for a write rate PostgreSQL handles comfortably at this scale.

**Consequences.**
- One extra short write per request. `UNLOGGED` skips the WAL; after a crash counters restart from zero, which only
  relaxes limits briefly. Counters are not replicated to standbys.
- Fixed windows allow a burst of up to twice the limit across a window boundary; acceptable for abuse control.
- The account lockout in `app_user` remains the durable brute-force control.
- If PostgreSQL is down, checks fail with an error, which matches the rest of the application (it cannot serve
  requests without the database either).
