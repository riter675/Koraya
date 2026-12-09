# KORAYA — engineering baseline

> Snapshot before the hardening work: it is kept unchanged as the reference. Current status of every finding:
> [SECURITY_HARDENING.md](../security/SECURITY_HARDENING.md); what remains: [REMEDIATION_PLAN.md](REMEDIATION_PLAN.md).

Audit of `main` at commit `89ad69d` (2026-12-09), working tree clean, in sync with `origin/main`. Every finding
below was checked against the source at that commit; findings from the earlier external review that turned out to
be already addressed are listed as such. Severities: CRITICAL, HIGH, MEDIUM, LOW, INFORMATIONAL.

## 1. Architecture

- **Backend**: Kotlin 2.3, Spring Boot 4.1, JDK 21, modular monolith (`identity`, `organizations`, `authorization`,
  `imports`, `transactions`, `reconciliation`, `expenses`, `reports`, `developer`, `audit`, `privacy`, `retention`,
  `notifications`, `shared`), JDBC through `JdbcClient` (ADR-0004), PostgreSQL 17, 12 Flyway migrations, module
  boundaries enforced by `ArchitectureTest`.
- **Frontend**: Next.js 16 App Router with a BFF (`frontend/src/app/bff`): sealed HttpOnly session cookie, CSRF
  checks, nonce CSP, single-flight refresh. The browser never holds a token.
- **Async**: transactional outbox (`FOR UPDATE SKIP LOCKED`, lease, exponential backoff with full jitter, DEAD
  state), idempotency records, webhook deliveries as outbox consumers.
- **Runtime**: `docker-compose.yml` (PostgreSQL, Mailpit, optional ClamAV, app). The app image runs as a non-root
  user on a JRE-only base. No staging or production environment exists.

## 2. Strengths confirmed in code

| Area | Evidence |
|---|---|
| Money | `Money` value object over `BigDecimal`; amounts stored as `NUMERIC`; currency checked on every arithmetic; frontend uses BigInt minor units; XLSX cells read through `NumberToTextConverter`, never `Double.toString` |
| Tenant isolation | `AccessGuard` (404 for non-members, 403 for missing permission) + `organization_id` predicates + PostgreSQL RLS (V8) entered with `SET LOCAL ROLE fincore_app` |
| Identity | Argon2id, TOTP + recovery codes, opaque sessions with hashed tokens, refresh rotation with replay revocation, lockout with backoff |
| Audit | `audit_event` append-only by trigger (UPDATE, DELETE, TRUNCATE refused); purge only through `audit_purge_before` (≥ 1 year, bounded, self-audited); audit coverage test over every state-changing endpoint |
| Imports | Size limits, POI zip-bomb guards, formula-injection neutralisation on CSV export and string-only XLSX cells, duplicate fingerprints, optional ClamAV (fails closed when enabled) |
| Webhooks | HTTPS only, every resolved address checked against private / reserved ranges at registration and before each delivery, redirects never followed, response body discarded, HMAC signatures, secrets encrypted |
| Reconciliation | Only exact matches are auto-confirmed; amount differences require four-eyes approval |
| Testing | 160 backend tests (unit + Testcontainers integration), 47 frontend unit tests, 28 BFF integration checks, 14 Playwright E2E with axe |

## 3. Findings

### HIGH

| ID | Finding | Evidence |
|---|---|---|
| H1 | **The application connects as the schema owner.** RLS only binds inside `SET LOCAL ROLE fincore_app`; every other path (authentication, workers, organization creation, audit `REQUIRES_NEW` writes) runs as the owner, which bypasses RLS and could `ALTER`/`DROP` tables, disable the audit trigger, or rewrite `flyway_schema_history`. In the local stack the owner is also the PostgreSQL superuser. | `application.yml` (`DB_USER` used by both Flyway and the pool), V8 header, ADR-0014 "Not covered" |
| H2 | **Webhook DNS-rebinding window.** `WebhookTargetPolicy.check` resolves and validates the host, then `java.net.http.HttpClient` resolves it again when connecting. A hostile DNS server can answer a public address to the check and `127.0.0.1` / `169.254.169.254` to the connection. | `WebhookDeliveryHandler` → `JdkWebhookSender.send(url, …)` |

### MEDIUM

| ID | Finding | Evidence |
|---|---|---|
| M1 | `AccessGuard.require` outside a transaction silently skips RLS in production (`fincore.tenancy.require-transaction` defaults to `false`; only tests set it). A future non-transactional endpoint would lose the second barrier without any signal. | `AccessGuard.enterTenantContext` |
| M2 | No backup, point-in-time recovery or tested restore procedure. | `docs/operations/runbook.md` has none |
| M3 | CI does not build or test the frontend (lint, types, unit, build, E2E) and does not check migrations on an empty database separately from tests. Actions are pinned by tag, not SHA. | `.github/workflows/ci.yml` |
| M4 | Field encryption keys come straight from environment variables; no key-encryption key, no re-encryption job, no inventory of which key protects how many values, no associated data (a ciphertext copied to another row still decrypts). | `FieldEncryptor` |
| M5 | Tenant-isolation tests cover a sample of tables (`RowLevelSecurityIT`, 4 tests), not every organization-scoped table, nor API-key / webhook / report boundaries systematically. | test inventory |
| M6 | No HTTP load test; the performance baseline (ADR-0017) measures SQL only. | `docs/operations/performance.md` |

### LOW

| ID | Finding | Evidence |
|---|---|---|
| L1 | XLSX report export writes `Long` and `BigDecimal` through `toDouble()`: exact up to 2^53 minor units / 15 significant digits, silently rounded beyond (CSV is exact). | `ReportFileWriter` |
| L2 | The BFF refresh coordination is process-local; with several BFF instances and no session affinity, two instances can refresh the same session concurrently and the backend's replay detection revokes it (availability issue, not a token leak). | `frontend/src/lib/server/refresh.ts` |
| L3 | No outbound port restriction for webhooks (any port 1–65535 on a public address). | `WebhookTargetPolicy.parse` |
| L4 | No dashboards or alert rules shipped with the metrics. | repository |

### INFORMATIONAL

- I1 — The earlier review's "possible floating-point money" concern does not hold: the only `Double` uses are
  metrics, backoff and the text-similarity score of the matching engine.
- I2 — Formula injection is already handled on exports; XLSX import reads values, never evaluates formulas.
- I3 — Outbox and webhook delivery are at-least-once; consumers are keyed by event id (`webhook_delivery` unique per
  endpoint and event). Documented as such in ADR-0010.
- I4 — Compliance notes exist (`docs/compliance/data-protection.md`) but no processing register, data-flow diagram
  or processor agreement template.

## 4. Missing tests

Systematic RLS coverage per table; cross-tenant API-key, webhook and report checks; webhook rebinding; outbox
with concurrent workers and expired leases at the database level; very large amounts through XLSX; restore drill;
HTTP load.

## 5. Dependency and supply-chain posture

Gradle dependencies locked (`gradle.lockfile`) and scanned by Trivy (HIGH/CRITICAL with a fix fails the build);
runtime image scanned. `npm audit --omit=dev`: 0 vulnerabilities (2026-12-09). Gitleaks on full history: clean
after `cb7ed26`. GitHub Actions referenced by major tag.

## 6. Test results at baseline

| Suite | Result (2026-12-09, local) |
|---|---|
| Backend `./gradlew test` | 160 tests, 0 failures, 0 errors |
| Frontend lint / types / unit | clean / clean / 47 passed |
| BFF integration | 28/28 |
| Playwright E2E + axe | 14 passed |
| GitHub Actions on `cb7ed26` | build-test, dependency-scan, secrets-scan: success |
