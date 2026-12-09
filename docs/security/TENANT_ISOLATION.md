# Tenant isolation

KORAYA is multi-tenant: one database, every tenant row carries `organization_id`. Isolation rests on three
independent barriers; each one alone should stop a cross-tenant access.

| Barrier | Mechanism | Where |
|---|---|---|
| 1. Authorization | `AccessGuard.require(org, permission)`: no active membership → 404 (existence not disclosed), missing permission → 403. API keys are bound to one organization and behave as strangers elsewhere | `authorization/AccessGuard.kt` |
| 2. Queries | Every tenant query filters on `organization_id`; composite foreign keys `(organization_id, id)` stop a row from pointing at another tenant's row | services, V4–V7 |
| 3. Database | Row-level security. Tenant transactions run as `fincore_app` with `app.org_id` set for the transaction only; the policies hide and refuse every other tenant's row. Outside a tenant, `fincore_system` (no DDL, no audit rewrite) | V8, V13, ADR-0014, ADR-0020 |

The pool login owns nothing and cannot bypass RLS; the application refuses to start otherwise
(`DatabasePrivilegeCheck`). A tenant check outside a transaction fails (`fincore.tenancy.require-transaction`).

## Table classification

Every table is either under RLS with a `tenant_isolation` (or `tenant_read`/`tenant_write`) policy for `fincore_app`
and a `system_*` policy for `fincore_system`, or declared global in `TenantIsolationIT`:

- Global (no tenant data, or keyed by user): `app_user`, `user_session`, `access_token`, `refresh_token`,
  `mfa_challenge`, `mfa_recovery_code`, `mfa_totp_factor`, `one_time_token`, `idempotency_record` (keyed by the
  authenticated principal), `rate_limit_window`, `flyway_schema_history` (not granted to the runtime at all).
- Special policies: `import_file` (visible through its visible import job), `audit_event` (tenant reads its own events,
  may write events without organization; no UPDATE/DELETE right for any runtime role), `outbox_event` (tenant may
  only append events of its own organization; reading and processing is for workers).

A new table fails the catalog test until it is classified.

## Automated evidence

`src/test/kotlin/com/fincore/shared/TenantIsolationIT.kt` seeds two organizations with data in every feature, then,
as organization A:

| Test | What it proves |
|---|---|
| catalog | every table is under RLS with tenant and system policies, or explicitly global; B's data reaches 18 tenant tables, so the checks below are not vacuous |
| database: read/update/delete | for every table with `organization_id`, B's rows are invisible to A's tenant role, and UPDATE/DELETE targeting them affect 0 rows |
| database: insert/move | inserting a copy of a B row, or moving an A row to B, is refused by RLS |
| fail closed | the tenant role without `app.org_id` sees no row in any RLS table and cannot insert |
| background ownership | no webhook delivery to another tenant's endpoint, no transaction under another tenant's account, no match pairing another tenant's transactions |
| API by path | ≥ 60 endpoint calls on B's organization path (every method of every tenant endpoint) answer 404 |
| API by id (IDOR) | ≥ 30 calls on A's own path with B's resource ids answer 404; B's state is byte-for-byte unchanged afterwards |
| API keys | A's key gets 404 on every B read endpoint and on B's ids under A's path |
| filters | a report or list filtered on B's account id returns an error, never B's figures |
| concurrency | 48 interleaved requests of both tenants on 8 threads only ever see their own rows; pooled connections come back as the runtime login with no tenant set |

`RowLevelSecurityIT` keeps the focused checks of ADR-0014 (search function bound to the tenant, context limited to
the transaction). The whole integration suite runs as the least-privilege runtime login.

## Known limits

- `fincore_system` has unrestricted data access under its policies: code running outside a tenant (authentication,
  workers) still relies on explicit predicates, now without DDL or audit-rewrite capability.
- Isolation of import files on disk does not apply: files are stored in the database (`import_file`).
