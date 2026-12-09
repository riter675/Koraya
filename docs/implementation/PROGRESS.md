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
| 6 Business finance | **Not started** | expenses, budgets, suppliers |
| 7 Audit completeness | Partial | audit written by all implemented mutating flows and queryable; no automated endpoint-coverage test, no retention |
| 8 Reporting | Partial | only `transactions/summary` and CSV export; no cash-flow/expense/reconciliation reports |
| 9 Developer platform | **Not started** | API keys, webhooks, per-key limits, sandbox |
| 10 Hardening | **Not started** | RLS, distributed limiter, ClamAV, OTel, EXPLAIN, load tests |
| In-app notifications | **Not started** | only email notifications exist |

## Migrations
`V1__foundation` · `V2__identity` · `V3__organizations` · `V4__financial_data` · `V5__reconciliation`

## Test evidence
Command: `./gradlew build --rerun-tasks` on Windows 11, JDK 21.0.13, Docker Desktop, Testcontainers
`postgres:17-alpine`. Result on 2026-12-09: **exit 0, 97 tests, 0 failures, 0 errors, 0 skipped**.

| Class | Tests |
|---|---|
| AuthenticationIT | 20 |
| ImportIT | 12 |
| OrganizationIT | 12 |
| FoundationTest | 10 |
| MatchingEngineTest | 7 |
| ReconciliationIT | 7 |
| TransactionIT | 7 |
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
no load test.

## Next steps (in order)
1. Phase 6: suppliers, expenses workflow (record payment only), budgets.
2. Phase 8: reports (cash-flow by period, expenses by category, reconciliation status) + XLSX export.
3. Phase 9: API keys (hashed, scoped), webhooks with HMAC-SHA256 via the outbox, SSRF-safe URL validation.
4. Phase 10: RLS policies with `SET LOCAL app.org_id`, shared rate limiter, ClamAV adapter, OTel, k6 load test,
   dependency scan in CI.
