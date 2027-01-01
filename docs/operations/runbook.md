# Operations runbook (development / pre-production)

No production environment exists. This runbook covers local and CI operation and the checks an operator needs.

## Prerequisites
JDK 21, Docker (for PostgreSQL and Testcontainers). On Windows, also source `~/.jdks/env.sh` (sets
`JAVA_HOME` and `-Djdk.net.unixdomain.tmpdir` — without it Gradle fails with "Unable to establish loopback connection").

## Run locally with Docker Compose
```bash
cp .env.example .env              # then set POSTGRES_PASSWORD, DB_RUNTIME_PASSWORD and CRYPTO_KEY_K1
./gradlew bootJar
docker compose up -d --build      # postgres:5432, mailpit UI :8025, app :8080 (bound to 127.0.0.1)
curl http://127.0.0.1:8080/actuator/health
```
Swagger UI: `http://127.0.0.1:8080/swagger-ui.html`. Emails: `http://127.0.0.1:8025`.
Stop: `docker compose down` (keeps the `pgdata` volume; `down -v` deletes the data).

## Configuration (environment variables)
| Variable | Purpose |
|---|---|
| DB_URL, DB_USER, DB_PASSWORD | PostgreSQL connection of the pool: the least-privilege runtime login (ADR-0020) |
| DB_MIGRATION_USER, DB_MIGRATION_PASSWORD | Schema owner used by Flyway only (defaults to DB_USER / DB_PASSWORD) |
| DB_RUNTIME_PASSWORD | Compose only: password given to the runtime login by the `db-roles` service |
| DB_REQUIRE_LEAST_PRIVILEGE | `true` (default): refuse to start if the pool login is superuser, has BYPASSRLS or owns tables |
| CRYPTO_ACTIVE_KEY_ID, CRYPTO_KEY_<ID> | AES-256-GCM key(s) for field encryption, base64 of 32 bytes |
| SMTP_HOST, SMTP_PORT, MAIL_FROM, MAIL_FROM_NAME | Outgoing mail (French, UTF-8 plain text; sender shown as `MAIL_FROM_NAME`, default KORAYA) |
| APP_BASE_URL | Base URL put in email links |
| CLAMAV_ENABLED (`FINCORE_CLAMAV_ENABLED`), `FINCORE_CLAMAV_HOST`/`_PORT` | Malware scanning of uploads through clamd (fails closed: 503 when clamd is unreachable) |
| PUSH_ENABLED, PUSH_EXPO_ACCESS_TOKEN | Mobile push notifications through Expo (ADR-0023). Off by default; the token is optional and, when Expo "enhanced push security" is on, required to send |
| TRACING_EXPORT_ENABLED, TRACING_SAMPLING_PROBABILITY, OTEL_EXPORTER_OTLP_TRACES_ENDPOINT | OpenTelemetry trace export (OTLP/HTTP), off by default |
| `FINCORE_RATELIMIT_STORE` | `postgres` (default, shared by all instances) or `memory` (single instance only) |
| `FORWARD_HEADERS_STRATEGY` | `none` (default) or `native`. Set `native` when the app sits behind the KORAYA BFF or a reverse proxy, so rate limits and audit use the client address from `X-Forwarded-For` (Tomcat trusts it only from internal proxy addresses). `docker-compose.yml` sets `native`. |

Never log or commit these values. The application refuses to encrypt with a blank key.

### Encryption keys (ADR-0021)
`CRYPTO_KEY_<ID>` are **key-encryption keys** (KEKs). They wrap the data keys stored in `data_encryption_key`; field
values are encrypted with data keys and bound to their row. Both rotations are online:

* **Data key** (yearly by default, `CRYPTO_DATA_KEY_MAX_AGE`): at startup an expired data key is retired and a
  new one created. The re-encryption job (hourly, `CRYPTO_REENCRYPT_ENABLED`) moves every value to the active
  key, then destroys retired keys that protect nothing (wrapped material erased, audited).
* **KEK**: set `CRYPTO_KEY_K2` (32 random bytes, base64; slots `k1`–`k3` exist) and `CRYPTO_ACTIVE_KEY_ID=k2`, keep `CRYPTO_KEY_K1`, restart.
  Startup re-wraps every data key with `k2` (audited as `crypto.data_key.rewrapped`). Once every instance runs with
  `k2` active, remove `CRYPTO_KEY_K1`. While format-1 values exist (`legacy:k1` in the metric below), keep `k1`.
* **Check before removing a key**: `fincore_crypto_encrypted_values{key=…}` (Prometheus) gives the number of values
  per key; `legacy:<id>` means values written before ADR-0021.
* **Revocation** of a compromised data key: create a new one (set its `created_at` past the max age or lower the
  max age, restart), let the job re-encrypt, and it is destroyed automatically. A compromised KEK: rotate the KEK as
  above; the data keys it wrapped are re-wrapped, the old KEK is then removed everywhere.
* The application refuses to start if a data key is wrapped by a KEK that is not configured.
* **Backups**: a database backup is unreadable without the KEKs. Store the KEKs in the secret manager, separately from
  the backups, and keep retired KEKs as long as backups wrapped by them are retained (see DISASTER_RECOVERY.md).

### KEKs in OpenBao/Vault Transit (ADR-0022)
* **Key** (once, by the platform team): `bao secrets enable transit`, then
  `bao write transit/keys/koraya type=aes256-gcm96 derived=true` (never `exportable=true`). Policy for the application:
  `path "transit/encrypt/koraya" { capabilities = ["update"] }`, the same for `transit/decrypt/koraya`, and
  `path "transit/keys/koraya" { capabilities = ["read"] }`. Nothing else.
* **Switch**: `CRYPTO_PROVIDER=transit`, `CRYPTO_TRANSIT_ADDRESS=https://…`, `CRYPTO_TRANSIT_TOKEN_FILE` (written and
  renewed by an agent), keep `CRYPTO_KEY_K1`, restart. Startup re-wraps every data key (`crypto.data_key.rewrapped`,
  `toKek=transit:koraya:v1`). Once all instances run on Transit, remove `CRYPTO_KEY_*`. Keep the old KEKs with the
  backups made before the switch.
* **Rotate**: `bao write -f transit/keys/koraya/rotate`, restart the instances (each start re-wraps to the new
  version), check that `SELECT DISTINCT kek_id FROM data_encryption_key WHERE status <> 'DESTROYED'` shows only the
  new version, then `bao write transit/keys/koraya/config min_decryption_version=<new>`.
* **Transit down**: running instances keep working (data keys are cached); a starting instance fails and must wait.
  Startup also fails if the key is exportable, not derived, or of another type.

## Backups and recovery
Procedures, targets (RPO 15 min, RTO 4 h) and drill results: [DISASTER_RECOVERY.md](DISASTER_RECOVERY.md).
* Before any migration deployment: `pg_dump -Fc` of the database, kept apart from the hosts.
* `deploy/backup/dr-drill.sh`: physical backup + point-in-time restore drill on throwaway containers.
* `deploy/backup/verify-logical-dump.sh <dump>`: proves a dump restores (roles first, see the DR document).
* After a point-in-time restore, revoke every session and expect outbox events to be delivered again.
* Backups include `audit_event`; keep them as long as the compliance policy requires for the audit trail.

## Health and metrics
* `/actuator/health` (aggregate), `/actuator/health/liveness` (process only: never restart a pod because the
  database is down) and `/actuator/health/readiness` (application state **and** the database: take the instance out
  of the load balancer when PostgreSQL is unreachable).
* Traces: W3C `traceparent` is continued; spans are exported only when `TRACING_EXPORT_ENABLED=true` and a collector
  listens at `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT`.
* `/actuator/prometheus` and `/actuator/metrics` answer only to clients whose **socket address** is in
  `FINCORE_MANAGEMENT_METRICS_ALLOWED_CIDRS` (default `127.0.0.1/32,::1/128`); `X-Forwarded-For` is ignored. In
  Docker, set it to the scraper's network (e.g. the compose subnet). Do not route `/actuator/*` through the public
  reverse proxy, otherwise the proxy's own address is what the app sees. All other actuator endpoints are denied.
* Logs: JSON (ECS) on stdout; the MDC field `requestId` equals the `X-Request-Id` header and the problem `traceId`. Grep a user's problem report by its `traceId`.

## Outbox
* Pending/failed events: `SELECT status, event_type, count(*) FROM outbox_event GROUP BY 1,2;`
* `DEAD` events failed 8 times; inspect `last_error`, fix the cause, then requeue:
  `UPDATE outbox_event SET status='PENDING', attempts=0, available_at=now() WHERE id='…';`
  Handlers are idempotent, so a requeue is safe.

## Imports stuck in PROCESSING
A job is re-claimed after its outbox lease expires (processing is one transaction; a crash rolls it back).
After 3 failed processing attempts the job becomes `FAILED` and can be retried via `POST /imports/{id}/retry`.

## Data retention (ADR-0018)
The purge runs daily at 03:30 UTC (`RETENTION_CRON`); disable with `RETENTION_ENABLED=false`. Check a run:
`SELECT occurred_at, metadata FROM audit_event WHERE action = 'retention.purge.completed' ORDER BY occurred_at DESC LIMIT 5;`
and the metric `fincore_retention_purged_total{rule=…}`. A failed run logs `Retention purge failed` and resumes the
next day (each batch commits on its own). With several instances every instance runs it; this is safe.

Deleting audit history is a manual, reviewed operation, never scheduled. Use a dedicated role that has been granted
`EXECUTE ON FUNCTION audit_purge_before(timestamptz, int)` and call it in a loop until it returns 0:
`SELECT audit_purge_before(now() - interval '10 years', 10000);` (each call holds a short lock that delays audit
writes; run it off-peak). Back up first. Cutoffs younger than one year are refused.

## Feature flags, reminders and usage measurement (ADR-0026)
A missing row in `feature_flag` means the default in `Feature` (on). Flags are changed by the schema owner, act at once
and need no restart; the application itself can only read them.

```sql
-- Switch a feature off everywhere
INSERT INTO feature_flag (flag_key, enabled, note) VALUES ('guidance.month_review', false, 'why')
ON CONFLICT (flag_key) DO UPDATE SET enabled = excluded.enabled, note = excluded.note, updated_at = now();
-- Experiment: half of the spaces get the feature, the others are the control group
INSERT INTO feature_flag (flag_key, kind, enabled, rollout_percent) VALUES ('personal.first_operation', 'EXPERIMENT', true, 50);
-- Back to the default
DELETE FROM feature_flag WHERE flag_key = 'guidance.month_review';
```

Keys: `import.mapping_memory`, `guidance.first_steps`, `guidance.month_review`, `personal.first_operation`,
`personal.monthly_summary`, `notifications.reminders`.

- **Reminders** run daily at 07:00 Lomé (`REMINDERS_CRON`); `REMINDERS_ENABLED=false` stops them (restart), the flag
  stops them at once. Metrics: `fincore.reminders.sent`, `fincore.reminders.failed`.
- **Usage measurement**: read `docs/compliance/data-protection.md` first. Needs `PRODUCT_ANALYTICS_ENABLED=true` and
  `PRODUCT_ANALYTICS_PSEUDONYM_KEY` (`openssl rand -base64 32`); the application refuses to start without the key.
  `fincore.product_events.dropped` above zero means a code mistake in an event. Measures: `docs/product/METRICS.md`.

## Database migrations
Flyway runs at startup. Migrations are forward-only; never edit an applied migration. The immutability triggers
on `audit_event` and `financial_transaction` must be dropped only through a reviewed migration.

## Malware scanning (ClamAV)
`docker compose --profile scan up -d` starts `clamav/clamav:1.4` (pinned by digest); the first start updates signatures
(minutes). `./gradlew engineTest` runs the scanner against this real engine (EICAR, archive, 10 MB limit, engine down).
Then set `CLAMAV_ENABLED=true`. While clamd is down, uploads answer 503 `SCAN_UNAVAILABLE` by design. Keep clamd's
`StreamMaxLength` ≥ 10 MB. Check: `docker compose logs clamav`, and a test upload of the EICAR string must give 422.

## Database roles (ADR-0020)
Before the first start of a version ≥ V13, and after any runtime password change, an administrator runs:
```bash
psql -v ON_ERROR_STOP=1 -v runtime_user=fincore_runtime -v runtime_password="$DB_RUNTIME_PASSWORD"      -v migration_user=<schema owner> -f deploy/postgres/bootstrap-roles.sql
```
Then point `DB_USER`/`DB_PASSWORD` at the runtime login and `DB_MIGRATION_USER`/`DB_MIGRATION_PASSWORD` at the owner.
At startup the log line `Database runtime login '…' is least-privilege` confirms the posture; otherwise the
application stops with the reason. Docker Compose does all of this through its `db-roles` service.

## Row-level security (ADR-0014)
Tenant requests run as role `fincore_app` under RLS; other work runs as `fincore_system` (ADR-0020). To inspect what
a tenant sees:
`BEGIN; SELECT set_config('app.org_id','<org uuid>',true); SET LOCAL ROLE fincore_app; …; ROLLBACK;`

## Rate limiting
Counters live in the UNLOGGED table `rate_limit_window` (lost on crash, which only relaxes limits briefly). To lift a
limit for one subject: `DELETE FROM rate_limit_window WHERE bucket_key LIKE 'auth|<ip>%';`

## Password hashing gate (sign-in bursts)
At most `FINCORE_IDENTITY_ARGON2_MAXCONCURRENT` Argon2 computations run at once (default: half the CPUs), at most
`…_MAXWAITING` requests wait (default 4×), each for `…_MAXWAIT` (5 s); beyond that sign-in, sign-up and password
changes answer 503 `AUTH_BUSY` with `Retry-After: 5`. Metrics: `fincore_auth_hashing_active`, `_waiting`,
`fincore_auth_hashing_rejected_total`. Sustained rejections mean the instance is too small for the sign-in rate: add
instances. Never lower the Argon2 cost to absorb load.

## Dependency and image scanning
CI job `dependency-scan` runs Trivy (image pinned by digest) on `gradle.lockfile` and on the runtime image, failing on
fixable HIGH/CRITICAL. After changing a dependency: `./gradlew dependencies --write-locks`. Accepted findings go in
`.trivyignore` with a reason and an expiry date.
