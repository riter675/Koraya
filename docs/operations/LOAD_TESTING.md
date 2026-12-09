# HTTP load testing

Status: **measured on one developer workstation on 2026-12-09.** These numbers show how the code behaves and where it
bends. They are **not** a capacity statement for production: k6, the API and PostgreSQL shared the same machine, and
cloud machines behave differently. Re-run the same profiles in staging (REMEDIATION_PLAN.md item 10).

`perf/k6/read-mix.js` is an older script that was never executed. It is superseded by `deploy/load/`. The SQL-level
baseline at 1 million rows (ADR-0017, `docs/operations/performance.md`) is still valid and complements this
document.

## 1. Environment

| Item | Value |
|---|---|
| Machine | Intel Core i7-8700 (6 cores / 12 threads), 32 GB RAM, Windows 11, Docker Desktop 29.10.1 (VM: 12 vCPU, 16 GB) |
| Stack | `deploy/load/docker-compose.load.yml`: an isolated project (`koraya-load`) with its own volume. PostgreSQL 17 (default settings), the API image built from the commit under test, Mailpit. |
| Configuration | As in production. The API runs with the least-privilege login and the PostgreSQL-backed rate limiter (600 requests/min per user). Only the sign-up and sign-in buckets are raised, so seeding can create many users from one address. |
| Load generator | k6 1.4.2 (image pinned by digest), inside the Docker network, so no port is published. |
| Data set (`seed.js`) | Created through the public API (sign-up, email verification through Mailpit, organization, account, CSV import): **40 tenants × 2,000 transactions + 1 tenant × 60,000**, i.e. 140,000 transactions, spread over 12 months. Seeding took 114 s. |

## 2. Workload (`workload.js`)

Each virtual user (VU) is the owner of one tenant and pauses 1–3 s between actions, like a person using the web
app. The per-user limit is therefore not what is measured. The mix of actions:

| Share | Request |
|---|---|
| 30 % | Transaction list, pages 0–2, 50 rows |
| 15 % | Text search (`q=`) |
| 10 % | Period summary |
| 15 % | Cash-flow report (24 months, monthly) |
| 10 % | Reconciliation report |
| 10 % | Organization details |
| 10 % | Write: comment on a transaction |

Targets, set as k6 thresholds:
- under 1 % errors;
- reads: p95 below 500 ms and p99 below 1.5 s;
- writes: p95 below 800 ms.

A crossed threshold is reported as is.

## 3. Results

Latencies are in milliseconds, measured by k6 per request (`http_req_duration`).

| Profile | Load | Requests | Rate | Errors | p50 | p95 | p99 | Max | Thresholds |
|---|---|---|---|---|---|---|---|---|---|
| baseline | 1 VU, 2 min | 62 | 0.5/s | 0 % | 16.0 | 38.4 | 88.3 | 125 | ok |
| normal | 0→30 VU in 1 min, then 4 min | 4,063 | 13.4/s | 0 % | 9.7 | 26.3 | 37.9 | 62 | ok |
| peak | 0→120 VU in 2 min, then 3 min | 14,534 | 48.0/s | 0 % | 6.3 | 20.2 | 34.2 | 66 | ok |
| stress | 150→300→500→800 VU, 2 min per step | 94,032 | 173.7/s | 0 % | 5.1 | 15.1 | 34.4 | 104 | ok |
| soak (run 1) | 40 VU, 30 min | 36,001 | 20.0/s | 0.11 % (see § 4.2) | 8.9 | 25.9 | 36.2 | 399 | ok |
| soak (run 2) | 40 VU, 17 min | 20,421 | 20.0/s | **0 %** | 6.8 | 22.3 | 33.1 | 524 | ok |
| recovery, no gate | see § 4.1 | 19,459 | 53.7/s | 0 % | 6.3 | 1,474 | 6,507 | 8,469 | **read threshold crossed** |
| recovery, with gate | see § 4.1 | 20,784 | 57.3/s | 2.78 % (503 by design) | 6.0 | 66.6 | 554 | 1,371 | reads ok; error threshold crossed by the 503s |

Latency falls as the load rises: with more concurrent users, the caches (JVM JIT, PostgreSQL buffers, connection
pool) stay warm. Even at 800 users, no error occurred and p99 stayed at 34 ms. Sustained throughput (174 req/s)
was limited by the users' think time, not by the server. No saturation point was reached for the reading workload
on this machine.

Per endpoint at peak (120 VU), p95: list 18.0 ms, search 30.1 ms, summary 14.3 ms, cash flow 17.5 ms,
reconciliation 19.5 ms, organization 10.4 ms, comment (write) 16.2 ms (`peak-summary.json`).

## 4. Findings

### 4.1 A burst of 600 simultaneous sign-ins saturates the CPU (recovery profile)

The profile runs 20 VU for 2 min, then **600 new VU at once** for 1 min, then 20 VU again.

| Phase | p50 | p95 | p99 |
|---|---|---|---|
| before | 11.8 | 38.0 | 655 |
| spike | 5.9 | 2,500 | 6,758 |
| after | 8.4 | 25.4 | 35.7 |
| `auth.login` (620 sign-ins) | **5,007** | **7,789** | 8,022 |

Each new VU signs in once. 620 Argon2id hashes at the OWASP baseline (19 MiB, 2 iterations) started within a few
seconds. The API container reached **1,016 % CPU** (about 10 of the 12 vCPUs), against 229 % for PostgreSQL. Reads
waiting behind them had a p99 of 4–5 s during that minute. Their p95 stayed at 17–45 ms. There were no errors, and
latency returned to normal right after the spike (after-phase p95 25 ms).

Conclusion: the bottleneck under a sign-in burst is password hashing, and that is by design. Lowering the Argon2
cost would weaken the protection of stored passwords; it was rejected.

**Fix, measured.** A bounded gate now lets at most half the CPUs hash at once (6 here), with a short bounded queue;
beyond that the API answers 503 `AUTH_BUSY` with `Retry-After: 5`, and the k6 client waits and retries as a real
client should (REMEDIATION_PLAN.md item 11). Same profile, fresh stack and seed:

| | Without the gate | With the gate |
|---|---|---|
| Spike phase p95 / p99 | 2,500 / 6,758 ms | **128 / 587 ms** |
| Reads (all phases) p99 / max | 4–5 s during the spike / 7 s | **36.8 ms / 755 ms** |
| Sign-in p95 per request | 7,789 ms | 779 ms (577 requests refused with 503, then retried; all 620 users signed in) |
| API CPU, max | 1,016 % | 766 % |
| Errors | 0 % | 2.78 %: the 577 refusals, counted on purpose (k6's `http_req_failed` threshold is crossed for that reason) |

Each refused sign-in waited 2.5–7.5 s before its retry, so the slowest users waited a few seconds to sign in, instead
of every user of the platform waiting. Sizing on the target hardware remains (item 10).

600 users signing in within the same second is far beyond the expected SME traffic.

### 4.2 Soak: one expected 401 per user (run 1)

Run 1 had exactly 40 failed requests for 40 VU, one per VU. Each was the first request after the 15-minute
access-token lifetime: the API answered 401, then the client refreshed and retried successfully. This is the
protocol working, not a server error. The k6 client now renews tokens one minute before expiry, as the web BFF does.
Run 2 (17 min, so every VU passed the 15-minute expiry) had **0 failed requests** and 40 proactive refreshes,
one per VU. There was no latency drift: p95 was 25.9 ms over 30 minutes in run 1 and 22.3 ms in run 2, in line with
the normal profile.

### 4.3 OFFSET pagination at depth (`pagination.js`)

The test used one user on the 60,000-transaction tenant, 50 rows per page, 25 requests per depth.

| Page (offset) | p50 | p95 |
|---|---|---|
| 0 (0) | 17.1 | 19.1 |
| 10 (500) | 17.2 | 25.6 |
| 100 (5,000) | 22.2 | 23.8 |
| 500 (25,000) | 40.1 | 48.2 |
| 1,199 (59,950) | 71.5 | 77.2 |
| search `q=client`, pages 0–100 | 73–77 | 81–83 |

The cost grows linearly with the offset but stays under 80 ms at the last page of 60,000 rows. Search costs the
same at every page: its cost is the matching and the total count, not the offset. **Decision: keep OFFSET
pagination** (the UI shows page numbers and totals). Switch to keyset pagination if a tenant passes about 500,000
transactions, or if the deep-page p95 exceeds 200 ms in production (REMEDIATION_PLAN.md item 13).

## 5. How to run

```bash
# throwaway secrets for the isolated stack (gitignored)
( umask 077; { echo "LOAD_DB_PASSWORD=$(openssl rand -hex 24)"; echo "LOAD_RUNTIME_PASSWORD=$(openssl rand -hex 24)"; \
  echo "LOAD_CRYPTO_KEY=$(openssl rand -base64 32)"; } > deploy/load/.env )
./gradlew bootJar
docker compose -f deploy/load/docker-compose.load.yml --profile obs up -d --build --wait app prometheus grafana
docker compose -f deploy/load/docker-compose.load.yml run --rm k6 run /scripts/seed.js          # ~2 min
docker compose -f deploy/load/docker-compose.load.yml run --rm -e PROFILE=baseline k6 run /scripts/workload.js
bash deploy/load/run-all.sh                     # normal peak stress recovery soak (~55 min), samples docker stats
docker compose -f deploy/load/docker-compose.load.yml run --rm k6 run /scripts/pagination.js
docker compose -f deploy/load/docker-compose.load.yml --profile obs down -v   # removes the data
```

On Windows Git Bash, set `MSYS_NO_PATHCONV=1` first; otherwise `/scripts/...` is rewritten to a Windows path and k6
does not find the script.

Outputs go to `deploy/load/results/` (gitignored, because `seed.json` holds the synthetic credentials). Never point
these scripts at an environment that holds real data.
