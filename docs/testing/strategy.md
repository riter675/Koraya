# Testing strategy

Run everything: `./gradlew build` (needs Docker; Testcontainers starts `postgres:17-alpine`).

## Layers
| Kind | Where | What it proves |
|---|---|---|
| Unit | `UnitTests.kt`, `MatchingEngineTest.kt` | Money parsing/precision, TOTP against RFC 6238 vectors, password policy, audit sanitizer, matching rules, row normalisation |
| Integration | `*IT.kt`, `FoundationTest` | Real HTTP (MockMvc) → real Spring context → real PostgreSQL with Flyway migrations. Covers authorization, validation, persistence, triggers, constraints |
| Concurrency | inside ITs | Parallel registration, refresh-token reuse race, idempotency key race, concurrent last-owner removal, competing reconciliation approvals — all against the real DB |
| Architecture | `ArchitectureTest` | Domain purity, no application→api dependency, no module cycles |
| Audit coverage | `AuditCoverageIT` (runs last) | Every state-changing endpoint has a declared audit action; every successful call of the whole suite left it under its request id (ADR-0018). Running the class alone skips the dynamic check (reported as skipped) |

Each tenant-scoped IT class (Import, Organization, Reconciliation, Transaction) asserts non-member → 404 and
insufficient role → 403, plus business-rule errors by their stable `code` (e.g. `REASON_REQUIRED`,
`INVALID_MATCH_SIDE`, `DUPLICATE_FILE`). Coverage is per feature, not exhaustive per endpoint: an automated
"every endpoint rejects non-members" test is a Phase 7 item.

## Conventions
* No mocks of the database or of our own services. The only test double is `RecordingEmailSender` (captures
  emails, can simulate SMTP outages for outbox tests).
* Test data is synthetic (`example.test` emails, generated statements in `Fixtures.kt`).
* The outbox scheduler is disabled in tests; tests call `outbox.drain()` so asynchronous effects are deterministic.
* Test Argon2 parameters are reduced (4 MiB, 1 iteration) for speed; production defaults are the `fincore.identity.argon2` properties class.
* `FoundationTest` writes the served OpenAPI document to `build/openapi/openapi.yaml`; copy it to
  `docs/api/openapi.yaml` when the API changes.

## Latest result
See [PROGRESS.md](../implementation/PROGRESS.md#test-evidence).

## Not covered yet
* Load/performance tests (k6) and `EXPLAIN ANALYZE` of hot queries.
* Fault injection beyond SMTP failures (DB failover, disk full, killed process mid-import — the latter is covered
  by design: one transaction per import job — but not by a test).
* Mutation testing, fuzzing of the CSV/XLSX parsers.
* Tests with very large real-world bank exports (only synthetic files up to the row limit).
