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
| 5 | Privacy notice and terms, DPA template, breach-notification procedure | Legal obligations of a processor and controller. | Item 1 | External + 2 days |
| 6 | External penetration test on staging | Independent check of authentication, isolation and SSRF. | Item 2, owner (cost) | External |

## P1: soon after

| # | Item | Why | Blocked by | Effort |
|---|---|---|---|---|
| 7 | KMS (or Vault/OpenBao Transit) adapter for the key-encryption keys | The keys are currently in process memory (ADR-0021). The port exists. | Item 2 (choice of provider) | 2–3 days |
| 8 | ClamAV with a real engine in staging (`CLAMAV_ENABLED=true`) | Only the protocol client is tested. | Item 2 | 0.5 day |
| 9 | Pin the runtime base image by digest; dependency bot (Renovate or Dependabot) | Supply chain. | — | 0.5 day |
| 10 | Re-run the load profiles in staging on the target machines | Workstation numbers do not transfer (LOAD_TESTING.md). | Item 2 | 1 day |
| 11 | Sign-in bursts: cap concurrent Argon2 computations per API instance (sign-ins queue instead of slowing every request) and size instances on the target hardware. Do not lower the Argon2 cost. | Measured: 620 simultaneous sign-ins took the API to 1,016 % CPU, sign-in p95 7.8 s and read p99 4–5 s for one minute; no errors, back to normal right after (LOAD_TESTING.md § 4.1). | Item 10 for sizing; the concurrency cap is a backend change | 1 day |
| 12 | Name and phone rectification endpoint; support procedure for data requests | Data subject rights. | — | 1 day |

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
