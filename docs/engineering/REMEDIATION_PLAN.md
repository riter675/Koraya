# Remediation plan

The findings of [ENGINEERING_BASELINE.md](ENGINEERING_BASELINE.md) that were fixed are listed with their evidence
in [SECURITY_HARDENING.md](../security/SECURITY_HARDENING.md). This plan covers **what remains**, in order. Each item
names what blocks it. "Owner" means a decision or authorization from the repository owner, such as an account, a
cost or legal advice.

## P0: before the first real customer data

| # | Item | Why | Blocked by | Effort |
|---|---|---|---|---|
| 1 | Legal review: IPDCP formality, hosting region and transfers, BCEAO scope, retention periods | No real data can be stored before the hosting location and legal basis are decided. | Owner (counsel) | External |
| 2 | Provision staging and prod (PRODUCTION_ARCHITECTURE.md): private network, managed PostgreSQL with a standby, secret manager, registry, TLS edge with cookie affinity | Nothing is hosted yet. | Owner (cloud account, cost) | 1–2 weeks |
| 3 | pgBackRest to remote object storage, cron schedule, `backup-metrics.sh`, first restore drill in staging | The backup chain is proven locally only; the RPO/RTO targets need remote storage. | Item 2 | 2–3 days |
| 4 | Alertmanager routing, node_exporter, external uptime probe | The alerts exist but reach nobody. | Item 2 | 1–2 days |
| 5 | Privacy notice and terms, DPA template; legal parts of the breach procedure (deadlines, regulator form, templates) | Legal obligations of a processor and controller. **Engineering part done**: INCIDENT_RESPONSE.md and DATA_SUBJECT_REQUESTS.md. | Item 1 | External |
| 6 | External penetration test on staging | Independent check of authentication, isolation and SSRF. | Item 2, owner (cost) | External |

## P1: soon after

| # | Item | Why | Blocked by | Effort |
|---|---|---|---|---|
| 7 | Operate the key-encryption keys outside the application | **Adapter done** (ADR-0022): OpenBao/Vault Transit, tested against a real OpenBao. Remaining: run an OpenBao/Vault cluster or pick a cloud KMS, and switch `CRYPTO_PROVIDER`. | Item 2 | 1–2 days of platform work |
| 8 | ClamAV in staging (`CLAMAV_ENABLED=true`) | **Engine tested** (`./gradlew engineTest`: EICAR, archive, 10 MB, engine down). Remaining: deploy clamd next to the API. | Item 2 | 0.5 day |
| 9 | Dependency bot (Renovate or Dependabot) | **Images pinned by digest** (runtime, compose, Testcontainers). Remaining: a bot opens PRs under its own bot account, which you have excluded so far. | Owner (decision) | 0.5 day |
| 10 | Re-run the load profiles in staging on the target machines | Workstation numbers do not transfer (LOAD_TESTING.md). | Item 2 | 1 day |
| 11 | Size API instances for sign-in bursts on the target hardware | **Gate done**: at most half the CPUs hash at once, bounded queue, 503 `AUTH_BUSY` beyond it (LOAD_TESTING.md § 4.1). Remaining: choose the instance size. | Item 10 | — |
| 12 | Screen for the rectification endpoint; verified email change | **API done**: `PUT /api/v1/me` (name, phone), audited; support procedure written. | Frontend work | 1 day |

## P2: improvements with a trigger

| # | Item | Trigger |
|---|---|---|
| 13 | Keyset pagination for the transaction list | When a tenant passes ~500 000 transactions, or when the deep-page p95 exceeds 200 ms in production. Measured today: 72 ms at offset 60 000 (LOAD_TESTING.md). |
| 14 | Shared store for BFF refresh coordination | Only if the load balancer cannot provide cookie affinity (PRODUCTION_ARCHITECTURE.md § 3). |
| 15 | Sliding-window rate limiting | If the fixed-window allowance (up to 2× the limit across a boundary) is abused. |
| 16 | postgres_exporter, slow-query dashboards | With the first production traffic. |
| 17 | Breached-password check (k-anonymity) | Product decision: it sends hash prefixes to a third party. |

## Not planned

- Payment initiation, custody of funds and electronic money are out of scope (ADR-0002). Any change reopens the
  regulatory analysis.
