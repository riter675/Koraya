# Security hardening (December 2026)

This document records what changed in response to the findings of
[ENGINEERING_BASELINE.md](../engineering/ENGINEERING_BASELINE.md), how each change is verified, and what remains.
Existing controls (Argon2id, TOTP MFA, opaque hashed tokens, refresh rotation with replay revocation, RLS, CSRF/CSP
in the BFF, audit trail) are described in the [threat model](threat-model.md) and the ADRs. None was replaced by a
weaker alternative.

## 1. Findings and their status

| ID | Finding | Change | Verification | Commit |
|---|---|---|---|---|
| H1 | The application connected as the schema owner and bypassed RLS outside tenant requests. | Separate roles (ADR-0020): Flyway runs as the owner; the application runs as `fincore_runtime` (no superuser, no BYPASSRLS, owns nothing). Tenant work uses `fincore_app`; system work (authentication, workers) uses `fincore_system` with explicit policies. The audit table refuses UPDATE and DELETE from the runtime roles. The API refuses to start if its login is privileged. | The whole test suite runs as the runtime login. The startup check was confirmed on the real compose stack. | ed9141d |
| — | Found while testing H1: `outbox_event` had no RLS (tenant A could read 4 events of tenant B). | RLS added, and tenants may only insert into it. | `TenantIsolationIT` | ed9141d |
| H2 | DNS rebinding on webhooks: the address was checked, then resolved again when connecting. | `PinnedWebhookSender` connects to the address that was checked, then runs TLS with SNI and certificate name verification on the original host. No redirects, a single deadline, and a bounded response. | 8 tests, including rebinding (host that cannot be resolved), wrong certificate name, redirect, timeout, large response, header injection. | c30555b |
| L3 | Webhooks could target any port. | Port 443 only by default (`fincore.webhooks.allowed-ports`). | `WebhookTargetPolicyTest` | c30555b |
| M1 | Without a transaction, tenant checks silently skipped RLS. | `fincore.tenancy.require-transaction` now defaults to true: the call fails instead of losing the second barrier. | Full suite | ed9141d |
| M4 | Field encryption keys came straight from the environment, with no rotation, no re-encryption and no associated data. | Envelope encryption (ADR-0021): environment keys wrap data keys stored in the database; values are bound to their row (AES-GCM associated data); both key levels rotate online; a re-encryption job runs; retired keys are destroyed once unused; key events are audited; a metric counts values per key. | `KeyManagementIT` (5 tests: context binding, legacy migration, data-key rotation and destruction, key-encryption-key rotation and missing key, wrapped-key swap, tenant access refused). Migration of the existing value checked on the local database. | 3e4ba98 |
| M5 | Isolation tests covered only a sample of tables. | `TenantIsolationIT`: every table is classified (tenant or global); reads, updates, deletes and inserts are tried across tenants; the database fails closed without context; ≥ 60 API probes by path and ≥ 30 IDOR probes, all 404 with the victim's data unchanged; API keys; filters; 48 concurrent requests. | 9 tests (TENANT_ISOLATION.md) | ed9141d |
| L1 | XLSX export rounded figures beyond 2^53 or 15 digits. | A figure becomes a numeric cell only when a double holds it exactly, otherwise a text cell with every digit. API amounts are capped at 2^53 − 1 minor units, the exact JSON range of browsers. | `ReportModelTest`, `UnitTests` | a1abc94 |
| L2 | BFF refresh coordination is local to each process. | Decision: cookie affinity at the load balancer; no shared store and no weakening of replay detection (PRODUCTION_ARCHITECTURE.md § 3). | Design decision. Nothing to test until a deployment exists. | — |
| — | Outbox: a worker whose lease had expired could overwrite the outcome recorded by the newer worker. | Outcome updates are fenced on the claim's attempt number; the metric `fincore_outbox_lease_lost_total` counts the cases. | `OutboxResilienceIT`. The fencing test fails without the fix. | d59cada |
| — | Import pipeline: protections were partly untested. | Tests added for strict encoding, UTF-16 and binary content refused, file names, and an XLSX zip bomb (with a control case). The import screen states whether the file was scanned. | `FileReadersTest` | a1abc94 |
| — | Sign-in bursts: 620 simultaneous Argon2 computations saturated the CPU and slowed every request (measured). | Bounded hashing gate: at most half the CPUs hash at once, bounded queue, then 503 `AUTH_BUSY` with `Retry-After`; same path for unknown accounts, so timing stays equal. Argon2 cost unchanged. | `PasswordHashingGateTest` (4) | after 68692d3 |
| — | Key-encryption keys only in process memory. | OpenBao/Vault Transit adapter (ADR-0022): derived, non-exportable key checked at startup, wraps bound to the data key id, migration and rotation through the existing re-wrap. Local stays the default. | `TransitKeyEncryptionIT` (5) against a real OpenBao 2.4.1 | after 68692d3 |
| — | Malware scanning tested against a fake clamd only. | Test against the real ClamAV engine, same pinned image. | `ClamavEngineIT` (6) via `./gradlew engineTest`: EICAR, EICAR in a zip, real XLSX, 10 MB, engine down → ERROR | after 68692d3 |
| M3 | The CI did not cover the frontend; actions were pinned by tag. | Frontend, E2E and migration jobs added; actions pinned by commit; Gitleaks and Trivy run from images pinned by digest. | Run on f1cf291: 6/6 jobs green. | f1cf291 |

## 2. Supply chain

- Gradle dependencies are locked (`gradle.lockfile`), and the Gradle wrapper is validated in CI.
- npm dependencies are locked (`package-lock.json`, `npm ci`).
- Trivy (0.77.0, pinned) scans both lockfiles and the runtime image, and fails the build on any fixable HIGH or
  CRITICAL. Local result on 2026-12-09: 0 for both lockfiles.
- Gitleaks (8.28.0, pinned) scans the full history: no leaks.
- Every base and service image is pinned by digest: runtime (`eclipse-temurin:21-jre-alpine`, still upgraded with
  `apk upgrade` at build time), compose, backup, load, observability stacks and Testcontainers. **Open:** an automated
  update flow. Renovate or Dependabot would open pull requests under a bot account, which the owner has excluded so
  far; until decided, digests are bumped by hand when Trivy reports a fixable finding.

## 3. Secrets handling

- No secret is in the repository. `.env.example` contains placeholders only, and `.env` and `deploy/load/.env` are
  gitignored. Gitleaks runs in CI.
- CI generates a fresh, throwaway secret on every run (E2E job), and masks the session secret in the logs.
- Key-encryption keys, database passwords, the session secret and the backup passphrase belong in a secret manager,
  kept separately from the backups (DISASTER_RECOVERY.md § 2).
- **No KMS or HSM is operated.** An OpenBao/Vault Transit adapter exists and is tested (ADR-0022), but no Transit
  server runs anywhere yet; with the default `local` provider the key-encryption keys live in process memory, read
  from the environment.

## 4. Remaining security work

1. Run OpenBao/Vault (or a cloud KMS) and switch `CRYPTO_PROVIDER=transit` (ADR-0022).
2. An external penetration test on staging.
3. An automated dependency update flow (owner decision on a bot account).
4. A WAF and request-size limits at the edge (PRODUCTION_ARCHITECTURE.md).
5. Legal parts of the breach procedure (INCIDENT_RESPONSE.md, marked *Counsel*).
6. Deploy clamd next to the API in staging (the engine itself is tested).
