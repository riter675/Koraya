# ADR-0020 Least-privilege database runtime: owner for migrations, two roles for the application

**Context.** ADR-0014 added row-level security, but the application connected as the schema owner. Owners bypass
RLS, so every path outside a tenant transaction (authentication, workers, organization creation, audit writes in
their own transaction) ran unrestricted, and the same login could `ALTER`/`DROP` tables, disable the append-only audit
trigger or rewrite `flyway_schema_history`. In the local stack that login was also the cluster superuser. The audit of
2026-12-09 also found that `outbox_event`, which carries tenant event payloads, had no policy: the tenant role could
read every organization's events.

**Decision.**
- Three logins/roles, created by `deploy/postgres/bootstrap-roles.sql` (idempotent, run by an administrator; in
  `docker-compose.yml` by the one-shot `db-roles` service):
  - the **migration owner** (`DB_MIGRATION_USER`) owns the schema and is used by Flyway only;
  - the **runtime login** (`DB_USER`, `fincore_runtime` by default): `NOSUPERUSER NOBYPASSRLS`, owns nothing, member of
    `fincore_app` and `fincore_system`, `statement_timeout` 60 s and `idle_in_transaction_session_timeout` 120 s;
  - `fincore_app` (tenant, unchanged from ADR-0014) and `fincore_system` (new, `NOLOGIN`): work outside one tenant.
- V13 grants `fincore_system` data rights only, and gives it an explicit `system_access` policy on every RLS table
  (RLS denies non-owners by default). `flyway_schema_history` is not granted. `UPDATE`/`DELETE` on `audit_event` are
  revoked from both roles: the append-only rule no longer rests on the trigger alone.
- `outbox_event` is now under RLS: tenants may only insert events of their own organization (or none) and cannot read,
  update or delete the outbox; workers (system role) process it.
- `DatabasePrivilegeCheck` runs at startup, after Flyway, and stops the application if the pool login is a superuser,
  has `BYPASSRLS`, owns a table (directly or through a role) or lacks one of the two roles
  (`fincore.database.require-least-privilege`, default true).
- `fincore.tenancy.require-transaction` now defaults to true in every environment: a tenant check outside a
  transaction fails instead of silently skipping RLS.
- The integration suite connects as the runtime login created by the real bootstrap script; owner-level test set-up
  goes through an explicit `adminJdbc`.

**Not done.** Workers share `fincore_system`; a narrower worker role per job would need each job's exact table set
and is left for later. `fincore_system` has `USING (true)` access, so code running outside a tenant still relies on
its explicit `organization_id` predicates (as before), now without DDL or audit-rewrite capabilities.
`idempotency_record` stays global: it has no organization column and is always read by the authenticated principal.

**Consequences.** A compromised application or SQL injection can no longer change the schema, disable the audit
trigger, read the migration history or bypass RLS through the owner. Existing databases migrate in place (V13 is
additive). Deployments must create the runtime login before upgrading (see the runbook).
