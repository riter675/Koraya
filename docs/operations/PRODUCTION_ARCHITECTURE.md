# Production architecture

Status: **target design. No environment has been provisioned, and nothing is deployed.** Everything in this
document that is not marked "existing" is a plan.

A reduced single-host setup for demonstrations with synthetic data (one server, no standby, no external key
service) is described in DEPLOY_SINGLE_HOST.md. It is not this production design.

## 1. Components

```
 Browser ──TLS──> Edge: reverse proxy / load balancer (TLS 1.2+, HSTS, WAF rules, request size limits)
                     │  cookie-based affinity for the web tier
                     ▼
            Web BFF (Next.js, ≥2 instances)          sealed HttpOnly session cookie, CSRF, CSP (existing)
                     │  private network only
                     ▼
            API (Spring Boot, ≥2 instances, stateless)  /actuator only reachable from the monitoring network
              │        │          │            │
              │        │          │            └─> SMTP provider (transactional email)
              │        │          └─> ClamAV (clamd, private, fail-closed)  (existing client)
              │        └─> Customer webhook endpoints: egress through a proxy / NAT with a fixed IP,
              │            443 only, private ranges refused (existing policy)
              ▼
   PostgreSQL 17 primary ──streaming──> standby (another zone)
         │ WAL + backups (pgBackRest, encrypted)
         ▼
   Object storage in another region / provider (versioned, object lock)

 Secrets manager: DB passwords, CRYPTO_KEY_k*, KORAYA_SESSION_SECRET, pgBackRest passphrase
 Monitoring: Prometheus + Alertmanager + Grafana, log store, OTLP collector (OBSERVABILITY.md)
```

| Component | Instances | State | Notes |
|---|---|---|---|
| Edge proxy / load balancer | Managed, or 2 instances | None | Terminates TLS. Forwards the client address, and the API trusts it only from the proxy (`FORWARD_HEADERS_STRATEGY`). Never exposes `/actuator`. |
| Web BFF | ≥ 2 | None (sealed cookie) | **Requires cookie affinity** (see section 3). |
| API | ≥ 2 | None | Rate-limit counters, outbox, idempotency and refresh rotation all live in PostgreSQL, so instances can be added freely (existing). |
| PostgreSQL | 1 primary + 1 standby | All data | Managed service, or Patroni on VMs. `max_connections` sized for instances × pool (`DB_POOL_SIZE`, 20 per API instance by default) plus migrations and operators. |
| Backups | pgBackRest | Remote repository | DISASTER_RECOVERY.md. |
| ClamAV | 1–2 | Signatures | `CLAMAV_ENABLED=true`. The API refuses uploads when no verdict is available (fail-closed, existing). |

## 2. Environments

| | dev | test (CI) | staging | prod |
|---|---|---|---|---|
| Purpose | Developer machine | Every push and pull request | Rehearsal of the next release on production-like infrastructure | Customers |
| Runs on | `docker-compose.yml` (existing) | GitHub Actions: Testcontainers, compose stack for E2E (existing) | Same topology as prod, smaller | Section 1 |
| Data | Synthetic | Synthetic, discarded | Synthetic or anonymized. **Never a raw copy of production.** | Real |
| Secrets | `.env` (gitignored) | Generated per run (existing) | Secret manager, separate keys | Secret manager, separate keys, restricted access |
| Email | Mailpit | Mailpit | Provider sandbox | Provider |
| Deployment | Manual | Automatic | Automatic from `main` after CI passes | **Manual approval** of an image already validated in staging |
| Backups / DR drill | `pg_dump` before risky changes | Drill scripts can run | Quarterly drill restoring a prod backup | Continuous backups. Drills are never run here. |

Production and staging use different cloud accounts or projects, so a staging credential cannot reach production.

## 3. Sessions across several BFF instances

The BFF coordinates token refreshes inside its own process: one backend call per refresh token (single-flight),
then a 60 s cache of the result. The API revokes a whole session when a spent refresh token is replayed, which is
deliberate theft detection.

The risk: with two BFF instances and no affinity, two parallel requests from one browser can reach different
instances at the moment of a refresh. Both instances then refresh, the second is seen as a replay, and the user is
signed out. Nothing leaks; the user simply has to sign in again.

**Decision: cookie affinity at the load balancer, no shared store.** All requests of one browser then go to one
instance, where the existing coordination already applies. A shared store (Redis) adds a stateful component, a
network dependency on every refresh, and its own failure mode. It would only be justified if the load balancer
could not provide affinity. In that case, use a lock on the refresh-token hash with a TTL of a few seconds, and keep
the result for 60 s.

Weakening the backend's replay detection, for example with a reuse window, was rejected. It would replace a
security control with a weaker one.

## 4. Release and migration process

1. CI (existing) builds and tests the backend, frontend, E2E, migrations, secrets scan and vulnerability scans.
2. The image is tagged with the commit SHA and pushed to the registry. **Not configured yet.**
3. Staging deploys that image automatically. Migrations run first, as a separate one-off job with the owner
   credentials (`DB_MIGRATION_*`). The application itself runs with the least-privilege login (ADR-0020).
4. Smoke tests and E2E run against staging.
5. Production: an operator approves the same image. The migration job runs, then a rolling restart of the API and
   then the BFF.
6. Migrations follow expand / contract: add columns or tables first, deploy code that uses both shapes, remove the
   old shape in a later release. A migration must not lock a large table for a long time; use
   `CREATE INDEX CONCURRENTLY` in its own migration. The CI forbids editing a released migration (existing).
7. Rollback means redeploying the previous image. Expand / contract keeps the schema compatible. A destructive
   migration is never rolled back by hand: restore from backup (DISASTER_RECOVERY.md).

## 5. Sizing (starting point)

On one workstation with 6 cores, 800 concurrent virtual users kept p95 at 15 ms with no errors (LOAD_TESTING.md).
That is far above the expected SME load. The production starting point is therefore set by availability, not
capacity:
- 2 API instances (1 vCPU, 1–2 GB each);
- 2 BFF instances;
- PostgreSQL with 2 vCPU and 4–8 GB of RAM, on SSD storage.

Re-measure in staging on the target infrastructure before the first customers. Workstation numbers do not transfer
to cloud machines.

## 6. Network and data residency

- Only the edge is public. The API, PostgreSQL, ClamAV and monitoring live on private subnets. Security groups allow
  only the flows listed in section 1.
- Webhook egress leaves through a fixed address, so customers can allow-list it. The SSRF policy still applies
  inside the API (pinned addresses, port 443, private ranges refused).
- **Hosting region:** where personal data of Togolese and UEMOA customers may be hosted, and under which transfer
  conditions, is a legal question (COMPLIANCE_READINESS.md). The region must be chosen with counsel before any real
  data is stored.
