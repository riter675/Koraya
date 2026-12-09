# Operations runbook (development / pre-production)

No production environment exists. This runbook covers local and CI operation and the checks an operator needs.

## Prerequisites
JDK 21, Docker (for PostgreSQL and Testcontainers). On Windows, also source `~/.jdks/env.sh` (sets
`JAVA_HOME` and `-Djdk.net.unixdomain.tmpdir` — without it Gradle fails with "Unable to establish loopback connection").

## Run locally with Docker Compose
```bash
cp .env.example .env              # then set POSTGRES_PASSWORD and CRYPTO_KEY_K1 (openssl rand -base64 32)
./gradlew bootJar
docker compose up -d --build      # postgres:5432, mailpit UI :8025, app :8080 (bound to 127.0.0.1)
curl http://127.0.0.1:8080/actuator/health
```
Swagger UI: `http://127.0.0.1:8080/swagger-ui.html`. Emails: `http://127.0.0.1:8025`.
Stop: `docker compose down` (keeps the `pgdata` volume; `down -v` deletes the data).

## Configuration (environment variables)
| Variable | Purpose |
|---|---|
| DB_URL, DB_USER, DB_PASSWORD | PostgreSQL connection |
| CRYPTO_ACTIVE_KEY_ID, CRYPTO_KEY_<ID> | AES-256-GCM key(s) for field encryption, base64 of 32 bytes |
| SMTP_HOST, SMTP_PORT, MAIL_FROM | Outgoing mail |
| APP_BASE_URL | Base URL put in email links |

Never log or commit these values. The application refuses to encrypt with a blank key.

### Rotating the encryption key
Add `CRYPTO_KEY_K2`, set `CRYPTO_ACTIVE_KEY_ID=k2`, restart. New values are written with `k2:`; old `k1:` values
remain readable while `k1` is configured. A re-encryption job is **not** implemented yet; keep `k1` until it is.

## Health and metrics
* `/actuator/health` (aggregate, includes the database), `/actuator/health/liveness`, `/actuator/health/readiness`
  (Spring Boot defaults: readiness reflects application state only — adding `db` to the readiness group is a
  Phase 10 item).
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

## Backups
Not automated yet. For any shared environment: daily `pg_dump -Fc`, WAL archiving for PITR, and a tested restore.
The `audit_event` table must be included and retained per the compliance policy.

## Database migrations
Flyway runs at startup. Migrations are forward-only; never edit an applied migration. The immutability triggers
on `audit_event` and `financial_transaction` must be dropped only through a reviewed migration.
