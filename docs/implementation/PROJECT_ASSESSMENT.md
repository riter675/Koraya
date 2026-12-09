# Project assessment

Date: 2026-12-09. Source of requirements: the pasted *Cahier des charges technique et fonctionnel — Fintech Core
Backend & Financial Operations Platform* v1.0 (the `.docx` was not present on disk; the pasted text is authoritative).

> Honesty note: this assessment was written retrospectively, after Phases 0–5 were implemented, because the work
> started directly from the specification. It records the starting state as it was found, and the decisions taken.

## 1. Starting state

| Item | Finding |
|---|---|
| Repository | `C:\Users\Utilisateur\Projets\fintech-core` did not exist; greenfield. No legacy code, no data to preserve. |
| JDK | None installed. Temurin 21.0.13.1+2 installed to `~/.jdks` (user-level, no admin rights). |
| Build tool | None. Gradle 9.9.3 wrapper added, distribution sha256 pinned in `gradle-wrapper.properties`. |
| Docker | Docker Desktop present but stopped; started manually. Required by Testcontainers. |
| Windows quirk | JDK loopback failed with "Unable to establish loopback connection" until `-Djdk.net.unixdomain.tmpdir` pointed to a short writable path (`~/.jdks/env.sh`). Not needed on Linux CI. |
| Missing tools | `unzip` absent (Python `zipfile` used instead). |

## 2. Requirements reading — what the spec asks for

* A multi-tenant financial operations backend for SMEs in Togo / UEMOA (XOF, 0 decimals; multi-currency registry).
* Identity: registration, email verification, Argon2id, sessions with refresh rotation, TOTP MFA, recovery codes,
  password reset, brute-force protection.
* Organizations with 7 roles (Owner, Administrator, Finance Manager, Accountant, Operator, Auditor, Viewer).
* CSV/XLSX statement import with validation, error reports, duplicate detection.
* A **transaction registry** of imported facts (not a ledger: no real money movement), categorisation, comments, export.
* Reconciliation of bank statements against book records, with automatic and manual matching.
* Business finance: expenses, budgets, suppliers — *without* executing payments.
* Audit trail, reporting, developer platform (API keys, webhooks), hardening.
* Cross-cutting: `/api/v1`, RFC 9457 errors, idempotency, transactional outbox, structured logs, metrics, OpenAPI.

## 3. Risks identified up front

| Risk | Mitigation chosen |
|---|---|
| Cross-tenant data leaks | Every tenant query takes `organization_id`; `AccessGuard` returns 404 to non-members; composite FKs `(organization_id, id)` make cross-tenant references impossible in the DB. RLS is **not** yet enabled (see gaps). |
| Money rounding | All amounts are `bigint` minor units; parsing via `BigDecimal`, excess precision rejected, never `Double`. |
| Duplicate imports / double reconciliation | DB unique constraints (file hash per account, external ref, fingerprint, partial unique "one CONFIRMED match per transaction"), not application checks alone. |
| Lost side effects (emails) | Transactional outbox written in the same transaction as the business change. |
| Replayed POSTs | Database-backed idempotency keys. |
| Tampering with history | Append-only `audit_event` and immutable imported facts enforced by triggers. |
| Scope creep into regulated activity | No endpoint moves money; reports are labelled `IMPORTED_FLOWS_NOT_A_VERIFIED_BALANCE`. |

## 4. Deliberate deviations from the spec wording

Each has an ADR in `docs/architecture/adr/`.

* JDBC (`JdbcClient`) instead of JPA — ADR-0004.
* Opaque DB-backed tokens instead of JWT — ADR-0003.
* Tenant in the path (`/organizations/{orgId}/...`) instead of a tenant header or flat paths — ADR-0008.
* Members are added via invitation, not direct `POST /members` with a user id — ADR-0009.
* Import files stored in PostgreSQL `bytea` (bounded at 10 MB) instead of object storage — ADR-0006.
