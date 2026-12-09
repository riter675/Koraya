# Observability

Status: the metrics, alert rules and dashboard are **implemented and checked against a running stack** (the
isolated load-test stack, 2026-12-09). No hosted Prometheus, Grafana or Alertmanager exists yet. Routing alerts to
people (email, SMS, on-call rota) is still to be done for each environment.

## 1. Signals

| Signal | Source | Notes |
|---|---|---|
| Metrics | `/actuator/prometheus` (Micrometer) | Served only to the addresses in `FINCORE_MANAGEMENT_METRICS_ALLOWED_CIDRS`. Never routed through the public proxy. |
| Logs | JSON (ECS) on stdout | The `requestId` in the logs equals the `X-Request-Id` header and the `traceId` of problem responses. No secrets or tokens are logged (redaction is tested). |
| Traces | OpenTelemetry (ADR-0016) | Spans always exist and trace ids appear in the logs. Export to OTLP starts once `TRACING_EXPORT_ENABLED=true`. Sampling defaults to 10 %. |
| Health | `/actuator/health/liveness`, `/actuator/health/readiness` | Readiness includes PostgreSQL. Liveness does not, so a database outage does not cause restart loops. |
| Backups | `deploy/backup/backup-metrics.sh` → node_exporter textfile | Time of the last completed backup, repository readability, last archived WAL segment, last archiving failure. |

### Application metrics (names as exported to Prometheus)

| Metric | Type | Meaning |
|---|---|---|
| `http_server_requests_seconds_bucket{method,uri,status,outcome}` | histogram | Request latency. Buckets run from 5 ms to 30 s, with SLO boundaries at 100/300/500 ms and 1/3 s. `uri` is the route template, so its cardinality is bounded. |
| `hikaricp_connections_{active,idle,pending,max}` | gauge | Database pool. `pending > 0` means requests are waiting for a connection. |
| `jvm_memory_used_bytes`, `process_cpu_usage`, `system_cpu_usage` | gauge | Runtime. |
| `fincore_outbox_backlog{status=pending\|processing}` | gauge | Outbox events waiting or claimed. Refreshed every 30 s from the partial indexes. |
| `fincore_outbox_overdue_seconds` | gauge | Age of the oldest event that is due and not yet claimed. Retries scheduled for later do not count. |
| `fincore_outbox_processed_total{type,result=success\|retry\|dead}` | counter | Outbox outcomes. |
| `fincore_outbox_lease_lost_total{type}` | counter | A handler outlived its lease, and its outcome was discarded (fencing). |
| `fincore_import_rows_total`, `fincore_import_failed_total`, `fincore_import_rejected_total`, `fincore_import_duration_seconds` | counter / timer | Import pipeline. |
| `fincore_webhook_delivery_total{result}` | counter | Webhook deliveries. |
| `fincore_auth_login_failures_total` | counter | Failed sign-ins. |
| `fincore_reconciliation_auto_confirmed_total`, `fincore_reconciliation_exceptions_total` | counter | Reconciliation runs. |
| `fincore_crypto_encrypted_values{key}` | gauge | Encrypted values per protecting key. `legacy:*` marks values written before ADR-0021. |

Micrometer creates counters on their first increment. On a fresh instance some series therefore do not exist yet,
which is normal. The alert expressions use `increase()` and `rate()`, which treat a missing series as "nothing
happened".

## 2. Alerts

Rules: `deploy/observability/prometheus/alerts.yml`.
- Syntax is checked with `promtool check rules`: 13 rules.
- Behaviour is checked with `promtool test rules alerts.test.yml`: 6 scenarios, each critical alert firing at the
  right moment and not before.
- All 13 rules were loaded and evaluated by Prometheus 3.5.0 against the load-test stack.

| Alert | Severity | Condition | First action |
|---|---|---|---|
| KorayaApiDown | critical | Scrape fails for 2 min | Check the instance, its logs and readiness. |
| KorayaHighErrorRate | critical | 5xx above 2 % for 10 min (with traffic) | Group logs by `traceId` and find the failing route on the dashboard. |
| KorayaLatencyHigh | warning | p95 above 500 ms for 15 min | Database pool, CPU, slow query log. Measured p95 is 15–26 ms. |
| KorayaDatabasePoolExhausted | warning | Requests wait for a connection for 5 min | Long transactions, lock waits, pool size against `max_connections`. |
| KorayaOutboxStalled | critical | An event has been due for more than 5 min | Workers stopped, or a handler is blocked: runbook § Outbox. |
| KorayaOutboxDeadLetters | warning | Events reached dead letter | Read `last_error` and fix the cause before any replay. |
| KorayaOutboxLeaseLost | warning | An event was processed twice | Slow handler: raise `fincore.outbox.lease-seconds` or fix the handler. |
| KorayaImportFailures | warning | More than 3 failed imports in 1 h | Import errors in the logs. |
| KorayaLoginFailureSpike | warning | More than 30 failed sign-ins per minute for 10 min | Possible credential stuffing. Rate limits and lockout are already active. |
| KorayaLegacyEncryptedValues | warning | Legacy-key values still present after 24 h | The re-encryption job is not running. |
| KorayaBackupStale | critical | No completed backup for 26 h | DISASTER_RECOVERY.md. |
| KorayaBackupRepositoryUnreadable | critical | The repository cannot be read | Passphrase, storage or network. |
| KorayaWalArchiveFailing | critical | The last WAL archiving attempt failed | The RPO is no longer met: fix archiving first. |

The thresholds are starting values. The latency threshold is about 20 times the p95 measured under load
(LOAD_TESTING.md). Revisit the thresholds after a month of real traffic.

## 3. Dashboard

`deploy/observability/grafana/dashboards/koraya-api.json` (20 panels) is generated by `build-dashboard.py`, and
the generated JSON is committed. It has four rows:

| Row | Panels |
|---|---|
| Traffic and errors | Request rate, 5xx ratio, p50/p95/p99, p95 per route |
| Capacity | Database pool, JVM heap, CPU |
| Background work | Outbox backlog, oldest due event, outcomes, imports, webhooks, failed sign-ins |
| Keys and backups | Values per key, hours since the last backup, minutes since the last archived WAL |

Provisioning files are in `deploy/observability/grafana/provisioning`.

## 4. Running it locally

```bash
docker compose -f deploy/load/docker-compose.load.yml --profile obs up -d --build --wait app prometheus grafana
# Prometheus: http://127.0.0.1:19090   Grafana: http://127.0.0.1:13000 (anonymous viewer, local only)
```

The anonymous Grafana access exists only for this local stack, bound to the loopback address. A shared environment
needs SSO or individual accounts in Grafana, Prometheus kept on the private network, and alerts routed through
Alertmanager.

## 5. Still to do in each environment

- Alertmanager routes: critical alerts page the on-call operator; warnings go to the team channel.
- node_exporter on the database host, with the cron job for `backup-metrics.sh`.
- A postgres_exporter (or a managed-database equivalent) for locks, replication lag and disk use.
- An OTLP collector for traces, and a log store with retention that matches the compliance policy.
- An external uptime probe on the public URL. The internal alerts do not see DNS or TLS failures.
