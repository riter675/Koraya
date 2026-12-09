# Progress

Last updated: 2026-12-09. **Not production-ready.**

## Phase status
| Phase | Status | Notes |
|---|---|---|
| 0 Foundations | Done | RFC 9457, correlation id, JSON logs, outbox, idempotency, append-only audit, ArchUnit, Dockerfile, compose (postgres + mailpit), CI workflow. OpenTelemetry tracing **not** added. |
| 1 Identity | Done | Argon2id, opaque sessions, refresh rotation + reuse detection, TOTP + recovery codes, reset, lockout, per-IP limit |
| 2 Organizations | Done | 7 roles, invitations, anti-escalation, last-owner rule, If-Match updates, history |
| 3 Import | Done | CSV/XLSX, magic bytes, mapping, exact amounts, row errors, duplicate file/row detection, retry. Malware scan port only (no ClamAV) |
| 4 Transactions | Done | filters, pagination, annotations with history, comments, summary, streaming CSV export with injection guard |
| 5 Reconciliation | Done | exact/strong/approximate, manual, approve/reject/reverse, exceptions, four-eyes |
| 6 Business finance | Done | suppliers (If-Match, archive), expense workflow DRAFT→SUBMITTED→APPROVED/REJECTED→PAID (payment only recorded, optionally evidenced by an imported debit), four-eyes in code and DB, budgets with live consumption, overlap exclusion constraint, overrun override with reason |
| 7 Audit completeness | Partial | audit written by all implemented mutating flows and queryable; no automated endpoint-coverage test, no retention |
| 8 Reporting | Done | cash-flow (day/week/month, empty buckets), expenses by category (imported debits or approved expenses), revenue by category, reconciliation status per account; CSV/XLSX export with `REPORT_EXPORT` permission, audit and nature label; totals tested against the registry. Query cost not measured |
| 9 Developer platform | Done (no sandbox) | org-bound API keys (hashed, scoped ∩ creator's role, expiry, revocation, per-key rate limit, admin/approval permissions never grantable), HMAC-SHA256 signed webhooks through the outbox (retries, DEAD, redelivery, delivery log, auto-disable), SSRF checks at registration and delivery. No sandbox organization |
| 10 Hardening | **Not started** | RLS, distributed limiter, ClamAV, OTel, EXPLAIN, load tests |
| In-app notifications | **Not started** | only email notifications exist |

## Migrations
`V1__foundation` · `V2__identity` · `V3__organizations` · `V4__financial_data` · `V5__reconciliation` · `V6__business_finance` · `V7__developer_platform`

## Test evidence
Command: `./gradlew build --rerun-tasks` on Windows 11, JDK 21.0.13, Docker Desktop, Testcontainers
`postgres:17-alpine`. Result on 2026-12-09 after Phase 9: **exit 0, 133 tests, 0 failures, 0 errors, 0 skipped**. Phase 6 tests
were re-run twice more earlier the same day: green both times.

| Class | Tests |
|---|---|
| AuthenticationIT | 20 |
| ImportIT | 12 |
| OrganizationIT | 12 |
| BusinessFinanceIT | 9 |
| ReportsIT | 9 |
| DeveloperPlatformIT | 7 |
| WebhookTargetPolicyTest | 5 |
| ReportModelTest | 4 |
| FoundationTest | 10 |
| MatchingEngineTest | 7 |
| ReconciliationIT | 7 |
| TransactionIT | 7 |
| ExpenseModelTest | 2 |
| OutboxAndIdempotencyIT | 6 |
| ArchitectureTest | 4 |
| MoneyTest | 4 |
| TotpTest | 4 |
| RecordNormalizerTest | 2 |
| AuditSanitizerTest | 1 |
| PasswordPolicyTest | 1 |

Container smoke test (manual, same day): `docker compose up` → health 200 → register 202 → verification email
received in mailpit → verify 200 → login → `/me` 200 → create organization 201 → OpenAPI served (51 paths).

The CI workflow (`.github/workflows/ci.yml`) has **not** been run: the repository is not pushed to any remote.

## Known defects and limits
See `docs/security/threat-model.md` § Known gaps. Main items: no RLS, in-memory rate limiter, no malware scan,
no dependency vulnerability scan executed, no retention/erasure jobs, readiness probe does not include the DB,
no load test. The `api` rate-limit bucket in configuration is not applied anywhere: session-authenticated API calls
have no general per-user limit (only auth endpoints per IP and API keys per key are limited).

## Next steps (in order)
1. Phase 10: RLS policies with `SET LOCAL app.org_id`, shared rate limiter, ClamAV adapter, OTel, k6 load test,
   dependency scan in CI, EXPLAIN ANALYZE of the report queries on a realistic volume.
2. Phase 7 completion: endpoint-vs-audit coverage test, retention policy.
