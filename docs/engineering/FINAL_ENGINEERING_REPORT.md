# Final engineering report: production-readiness work (December 2026)

Scope: the backend, the operations tooling and the CI of KORAYA. The frontend design was not part of this work.
Everything below was run or read on 2026-12-09; anything not run is marked as such.

## 1. Score

**84 / 100** (previous independent assessment: 76).

| Area | Weight | Before | Now | Why |
|---|---|---|---|---|
| Security architecture and controls | 25 | 19 | 23 | The application login no longer bypasses RLS. Isolation is tested across every table and every endpoint. Webhooks are protected against DNS rebinding. Envelope encryption with rotation is in place. Missing: KMS, external penetration test. |
| Financial integrity | 15 | 13 | 14 | Exact amounts end to end, exact exports, outbox fencing, concurrency tests. Missing: nothing structural; the limits are documented. |
| Reliability and recovery | 15 | 8 | 12 | Encrypted backups with point-in-time restore, rehearsed. Outbox resilience is tested. Missing: remote storage, a drill on real hosting. |
| Delivery pipeline | 10 | 6 | 9 | Backend, frontend, E2E on the real stack, migrations, secrets and vulnerability scans; actions pinned by commit; all green. Missing: image registry, deployment stages. |
| Performance evidence | 10 | 6 | 9 | HTTP load tests with 6 profiles, measured, and the bottleneck identified. Missing: measurements on the target infrastructure. |
| Observability | 10 | 5 | 8 | Alert rules tested with promtool, a dashboard, backup freshness metrics. Missing: alert routing, hosted stack. |
| Operations and compliance readiness | 15 | 9 | 9 | Architecture, disaster recovery and compliance documents written. Unchanged score: **nothing is hosted, and the legal review (IPDCP, hosting region, retention) has not started.** These items need the owner, not engineering. |
| **Total** | 100 | **66*** | **84** | |

\* The "Before" column is this report's own rescoring of the baseline with the same grid. It is lower than the 76 of
the earlier assessment, because that assessment did not know about H1 (application connected as the schema owner),
the outbox without RLS, or the DNS rebinding window.

**Update after the remediation work (same day, after 68692d3): 86 / 100.** Sign-in bursts are contained by a measured
gate (+1, performance); the key-encryption keys can be held by OpenBao/Vault Transit and ClamAV is tested against the
real engine (+1, security); rectification and the incident and data-request procedures exist (compliance unchanged:
counsel has not validated them). Full suite: 204 tests, 0 failures.

What keeps the score from 90+: no hosted environment, no KMS or Transit server operated, backups never sent to remote storage, alerts that
reach nobody, no third-party penetration test, and no legal validation. All are listed with what blocks them in
[REMEDIATION_PLAN.md](REMEDIATION_PLAN.md). **KORAYA is not production-ready until the P0 items there are done.**

## 2. What was done

| Commit | Change |
|---|---|
| ed9141d | Least-privilege database runtime (ADR-0020, V13): the API runs as `fincore_runtime`, refuses to start if that login is privileged, and the audit table cannot be modified by the application. RLS added on `outbox_event` (found missing by the new tests). `TenantIsolationIT` covers every table, ≥ 90 API probes and concurrency. |
| c30555b | Webhooks: connection pinned to the checked address, TLS name verification, port 443 only, no redirects, bounded response. |
| 3e4ba98 | Envelope encryption (ADR-0021, V14): data keys wrapped by environment keys, values bound to their row, online rotation of both key levels, re-encryption job, destruction of unused keys, audit, metric. |
| a1abc94 | Amounts capped at 2^53 − 1 minor units (exact in every JSON client); exact XLSX export; import tests (encoding, UTF-16, zip bomb); scan status shown truthfully. |
| d59cada | pgBackRest backups (encrypted, point-in-time restore) with a drill script; logical dump check; DISASTER_RECOVERY.md. Outbox lease fencing and resilience tests. |
| f1cf291 | CI: frontend job, Playwright E2E on the compose stack, migration immutability, actions pinned by commit, Gitleaks from a pinned image. |
| (final commit) | k6 load-test kit and results, outbox backlog metrics, Prometheus alert rules and tests, Grafana dashboard, backup freshness metrics, and the documents listed in § 4. |

## 3. Evidence (actually run)

| Check | Result |
|---|---|
| Backend tests (`./gradlew test`, Testcontainers PostgreSQL 17, run as the least-privilege login) | **194 tests, 0 failures, 0 errors** |
| Frontend: eslint, tsc, vitest | 0 errors (2 pre-existing warnings in config files), tsc OK, **47/47** |
| Playwright E2E (production build + real backend) | **14/14** locally; green in CI |
| GitHub Actions on f1cf291 | **6/6 jobs green**: backend, migrations, frontend, E2E, Gitleaks, Trivy |
| Trivy (lockfiles) | 0 fixable HIGH/CRITICAL in `gradle.lockfile` and `frontend/package-lock.json` |
| Gitleaks (full history) | No leaks |
| Mutation checks | Outbox fencing test fails without the fence; migration check refuses an edited V1; zip-bomb test checked against a control case |
| Physical DR drill (`dr-drill.sh`, run twice, last after the final changes) | **PASSED**: full backup 3 s; point-in-time restore + replay + promotion 3–4 s; 1000 rows before the target present, 0 after; repository unreadable without the passphrase; `backup-metrics.sh` exported the 5 freshness metrics |
| Logical dump restore of the local database | OK in 2 s once the roles exist (the missing roles were found and documented) |
| Real compose stack after V13/V14 | Migrations applied to the existing volume, least-privilege check passed, 1 existing secret re-encrypted |
| promtool | 13 rules valid, 6/6 rule tests pass; all rules loaded by Prometheus 3.5.0 against the running API |
| Load tests | LOAD_TESTING.md: 0 errors up to 800 VU (p95 15 ms); 17-min soak 0 errors (p95 22 ms); a burst of 620 simultaneous sign-ins saturates the CPU for a minute (password hashing, by design), no errors |

## 4. Documents

| Area | Documents |
|---|---|
| Engineering | [ENGINEERING_BASELINE](ENGINEERING_BASELINE.md), [REMEDIATION_PLAN](REMEDIATION_PLAN.md), this report |
| Security | [SECURITY_HARDENING](../security/SECURITY_HARDENING.md), [TENANT_ISOLATION](../security/TENANT_ISOLATION.md), updated [threat model](../security/threat-model.md) |
| Operations | [DISASTER_RECOVERY](../operations/DISASTER_RECOVERY.md), [PRODUCTION_ARCHITECTURE](../operations/PRODUCTION_ARCHITECTURE.md), [LOAD_TESTING](../operations/LOAD_TESTING.md), [OBSERVABILITY](../operations/OBSERVABILITY.md), updated [runbook](../operations/runbook.md) |
| Compliance | [COMPLIANCE_READINESS](../compliance/COMPLIANCE_READINESS.md) |
| ADRs | [0020](../architecture/adr/0020-least-privilege-database-runtime.md), [0021](../architecture/adr/0021-envelope-encryption.md) |

## 5. Decisions worth knowing

- **No KMS is claimed.** The KMS port exists; the keys still come from the environment.
- **No Redis.** BFF refresh coordination relies on cookie affinity at the load balancer. Weakening the backend's
  replay detection was rejected.
- **OFFSET pagination kept.** It was measured at 72 ms at offset 60,000; the trigger for switching to keyset
  pagination is documented.
- **The Argon2 cost was not lowered** to absorb sign-in bursts. Capacity and a concurrency cap are planned instead.
- **The development database image was not switched** to the Debian backup image, because the collation change
  could silently corrupt text indexes.
- **Nothing was deployed** anywhere, and no paid service was used.

## 6. Repository and identity

- Commits are authored by `riter675 <200674769+riter675@users.noreply.github.com>`, the owner's noreply identity.
  No co-author line, no collaborator added, no fork. History was never rewritten and no push was forced.
- Every commit above is on `origin/main` (github.com/riter675/Koraya). The final commit, which includes this report, comes right after f1cf291; its CI run is visible in the repository's Actions tab.
