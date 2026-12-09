# Implementation plan

Status of each phase is tracked in [PROGRESS.md](PROGRESS.md). Definition of done for every phase: migrations applied
by Flyway, integration tests against real PostgreSQL (Testcontainers) covering the happy path, authorization
(404 for non-members, 403 for missing permission), validation errors and at least one concurrency or replay case,
plus the ArchUnit layer rules staying green.

| Phase | Scope | Key acceptance checks |
|---|---|---|
| 0 Foundations | Gradle/Kotlin/Spring Boot skeleton, Flyway, RFC 9457 handler, correlation id, JSON logs, security headers, outbox, idempotency, audit table, ArchUnit, Docker, CI | health UP with DB; problem+json on 401/400; audit rows cannot be updated/deleted; outbox retries with backoff and goes DEAD |
| 1 Identity | register, verify email, login, refresh rotation with reuse detection, logout, sessions list/revoke, TOTP MFA, recovery codes, password change/reset, lockout, rate limit | anti-enumeration; reused refresh revokes the session; TOTP replay rejected; lockout escalates |
| 2 Organizations | create/update (If-Match), 7 roles, invitations, role change, revocation, last-owner rule, anti-escalation, history | concurrent last-owner removal leaves exactly one owner; Administrator cannot grant Owner |
| 3 Import | sources, accounts, CSV/XLSX upload, magic-byte detection, mapping, normalisation, error report, duplicate detection, retry | same file twice → `DUPLICATE_FILE`; partial import only when `allowPartial`; amounts exact |
| 4 Transactions | list/filter/paginate, detail, categorise, internal reference, comments, summary, streaming CSV export | imported facts immutable; CSV injection neutralised; export bounded |
| 5 Reconciliation | exact/strong/approximate matching, manual match, approve/reject/reverse, exceptions, four-eyes rule | at most one CONFIRMED match per transaction under concurrent approvals |
| 6 Business finance | suppliers, expenses (draft → submitted → approved/rejected → paid-recorded, no payment execution), budgets and consumption | approval requires permission and is not self-approval; budget consumption derived from approved expenses |
| 7 Audit completeness | every mutating endpoint writes an audit event; audit search/export; retention policy | test enumerating endpoints vs. audit actions |
| 8 Reporting | cash-flow, expenses by category, revenue, reconciliation status, CSV/XLSX export | totals reconcile with the registry; labelled as non-verified |
| 9 Developer platform | API keys (hashed, scoped, org-bound), per-key rate limit, webhooks with HMAC-SHA256 signature, retries via outbox, delivery log, sandbox org | signature verifiable; disabled key rejected; webhook retries then DEAD |
| 10 Hardening | PostgreSQL RLS as defence in depth, distributed rate limiter, ClamAV scanner, OpenTelemetry tracing, EXPLAIN ANALYZE of hot queries, load test (k6), failure injection | p95 targets measured, not assumed |

Ordering rationale: tenancy and identity first because every later table depends on `organization_id` and on the
permission model; import before reconciliation because matching needs real data; developer platform late because it
re-uses the outbox, idempotency and permission model rather than inventing its own.
