# Progress

Last updated: 2026-12-09. **Not production-ready.**

## Phase status
| Phase | Status | Notes |
|---|---|---|
| 0 Foundations | Done | RFC 9457, correlation id, JSON logs, outbox, idempotency, append-only audit, ArchUnit, Dockerfile, compose (postgres + mailpit), CI workflow. OpenTelemetry tracing added in Phase 10. |
| 1 Identity | Done | Argon2id, opaque sessions, refresh rotation + reuse detection, TOTP + recovery codes, reset, lockout, per-IP limit |
| 2 Organizations | Done | 7 roles, invitations, anti-escalation, last-owner rule, If-Match updates, history |
| 3 Import | Done | CSV/XLSX, magic bytes, mapping, exact amounts, row errors, duplicate file/row detection, retry. ClamAV adapter added in Phase 10 |
| 4 Transactions | Done | filters, pagination, annotations with history, comments, summary, streaming CSV export with injection guard |
| 5 Reconciliation | Done | exact/strong/approximate, manual, approve/reject/reverse, exceptions, four-eyes |
| 6 Business finance | Done | suppliers (If-Match, archive), expense workflow DRAFT→SUBMITTED→APPROVED/REJECTED→PAID (payment only recorded, optionally evidenced by an imported debit), four-eyes in code and DB, budgets with live consumption, overlap exclusion constraint, overrun override with reason |
| 7 Audit completeness | Done (legal periods open) | `AuditCoverageIT` checks all 56 state-changing endpoints against the audit rows of the whole suite (2 gaps found and fixed: TOTP enrollment, verification resend); daily retention purge (sessions, expired credentials, outbox, webhook deliveries, raw files of failed imports), audited and measured; audit history deletable only via `audit_purge_before()` (ADR-0018). Retention periods await legal validation; no account closure / erasure / data export yet |
| 8 Reporting | Done | cash-flow (day/week/month, empty buckets), expenses by category (imported debits or approved expenses), revenue by category, reconciliation status per account; CSV/XLSX export with `REPORT_EXPORT` permission, audit and nature label; totals tested against the registry. Query cost measured in Phase 10 |
| 9 Developer platform | Done (no sandbox) | org-bound API keys (hashed, scoped ∩ creator's role, expiry, revocation, per-key rate limit, admin/approval permissions never grantable), HMAC-SHA256 signed webhooks through the outbox (retries, DEAD, redelivery, delivery log, auto-disable), SSRF checks at registration and delivery. No sandbox organization |
| 10 Hardening | Done (partial evidence) | PostgreSQL RLS entered by `AccessGuard` (strict mode in tests), rate limits shared via PostgreSQL + per-user `api` limit, ClamAV INSTREAM adapter failing closed, OpenTelemetry tracing (export opt-in), readiness includes the DB, Trivy scan in CI + lockfile, query plans and in-process latencies measured on 1 M rows with two hot spots fixed. **No HTTP load test executed** (k6 script only); ClamAV not tested against a real engine; CI never run |
| Data subject rights | Done (self-service) | `GET /me/data-export`, `POST /me/close` (anonymisation, sole-owner guard, MFA step-up), ADR-0019. `PUT /me` rectifies name and phone (no screen yet) endpoint, no support procedure yet |
| In-app notifications | Done (web) | Reminder centre with per-person choices (ADR-0026); not in the mobile application |
| Product intelligence | Done (web), measurement off | Columns reused at import, first steps, month review, personal summary, reminders, usefulness answers, feature flags, usage measurement by consent (ADR-0026, `docs/product/METRICS.md`). Legal review needed before switching measurement on. No billing |

## Migrations
`V1__foundation` · `V2__identity` · `V3__organizations` · `V4__financial_data` · `V5__reconciliation` · `V6__business_finance` · `V7__developer_platform` · `V8__row_level_security` · `V9__shared_rate_limit` · `V10__tenant_text_search` · `V11__data_retention` · `V12__account_closure`

## Production-readiness engineering (2026-12-09)
Details and scoring: `docs/engineering/FINAL_ENGINEERING_REPORT.md`. Summary:
* Least-privilege database runtime (ADR-0020, V13), systematic tenant isolation tests (TenantIsolationIT, 9 tests),
  RLS added on `outbox_event` (it had none).
* Webhooks pinned to the checked address (no DNS rebinding), port 443 only.
* Envelope encryption with row-bound values, online rotation and re-encryption (ADR-0021, V14). No KMS configured.

Remediation plan, items done without the owner (2026-12-09, after 68692d3):
* Bounded Argon2 gate against sign-in bursts (503 `AUTH_BUSY`), cost unchanged.
* `PUT /api/v1/me`: rectification of name and phone, audited (no screen yet).
* OpenBao/Vault Transit provider for the key-encryption keys (ADR-0022), tested against a real OpenBao; not operated.
* ClamAV tested against the real engine (`./gradlew engineTest`).
* All images pinned by digest.
* INCIDENT_RESPONSE.md and DATA_SUBJECT_REQUESTS.md (engineering procedures; legal parts for counsel).
* Exact amounts end to end (2^53 − 1 cap, exact XLSX export); import hardening tests (encoding, zip bomb).
* Outbox lease fencing (a stale worker could overwrite a newer outcome), resilience tests, backlog metrics.
* Encrypted pgBackRest backups with point-in-time restore, rehearsed locally (DISASTER_RECOVERY.md).
* CI: frontend, Playwright E2E on the real stack, migration immutability, actions pinned by commit; all jobs green.
* k6 load tests (LOAD_TESTING.md), Prometheus alerts tested with promtool, Grafana dashboard (OBSERVABILITY.md).
* Backend suite: **194 tests, 0 failures** (runs as the least-privilege login). Frontend: 47 unit tests, 14 E2E.

## Test evidence
Command: `./gradlew build --rerun-tasks` on Windows 11, JDK 21.0.13, Docker Desktop, Testcontainers
`postgres:17-alpine`. Result on 2026-12-09 after data subject rights: **exit 0, 160 tests, 0 failures, 0 errors, 0 skipped**,
with `fincore.tenancy.require-transaction=true` (every tenant check of the suite ran under RLS). The audit coverage
check was itself verified by mutation: with the `auth.mfa.enrollment_started` audit call removed, `AuditCoverageIT`
failed naming `POST /api/v1/auth/mfa/totp/enroll`.

| Class | Tests |
|---|---|
| AuthenticationIT | 20 |
| ImportIT | 12 |
| OrganizationIT | 12 |
| FoundationTest | 11 |
| BusinessFinanceIT | 9 |
| ReportsIT | 9 |
| DeveloperPlatformIT | 7 |
| MatchingEngineTest | 7 |
| ReconciliationIT | 7 |
| TransactionIT | 7 |
| OutboxAndIdempotencyIT | 6 |
| WebhookTargetPolicyTest | 5 |
| ArchitectureTest | 4 |
| ReportModelTest | 4 |
| MoneyTest | 4 |
| RetentionIT | 5 |
| PrivacyIT | 5 |
| AuditCoverageIT | 4 |
| RowLevelSecurityIT | 4 |
| TotpTest | 4 |
| ClamdFileScannerTest | 3 |
| RateLimitIT | 3 |
| ExpenseModelTest | 2 |
| RecordNormalizerTest | 2 |
| MalwareScanIT | 1 |
| AuditSanitizerTest | 1 |
| PasswordPolicyTest | 1 |
| TracingIT | 1 |

Other evidence the same day (Phase 10):
* `./gradlew perfTest`: 1 000 002 transactions + 140 000 matches; results in `docs/operations/performance.md`.
  Measurement only (no pass/fail on timings). Reconciliation report 2.6 s → 0.3 s, text search 0.9 s → 0.1 s.
* Trivy 0.77.0 (local, Docker): `gradle.lockfile` 0 HIGH/CRITICAL; 1 MEDIUM (CVE-2026-118259, OpenTelemetry) fixed
  by overriding to 1.67.0. Runtime image: 12 fixable HIGH in Alpine packages → 0 after `apk upgrade`.

Container smoke test after Phase 10 (manual, compose stack): migrations V8–V10 applied, readiness 200 → register 202 →
verification email in mailpit → verify 200 → login → create organization → transaction search 200 → reconciliation
report 200 → unknown organization 404; rate-limit counters present in `rate_limit_window`; 0 ERROR log lines.
OpenAPI: 76 paths (78 after data subject rights).

The CI workflow runs on GitHub (riter675/Koraya) on every push; see the production-readiness section above.

## Known defects and limits
See `docs/security/threat-model.md` § Known gaps and `docs/engineering/REMEDIATION_PLAN.md`. Main items: nothing is
hosted yet, no KMS or Transit server operated, remote backup storage untested, alerts not routed, retention periods and hosting location awaiting legal review, no external penetration test.

## Next steps (in order)
See `docs/engineering/REMEDIATION_PLAN.md` (P0: legal review, staging/prod provisioning, remote backups, alert
routing, privacy documents, penetration test).
