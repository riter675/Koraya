# ADR-0014 PostgreSQL row-level security as a second tenant barrier

**Context.** Tenant isolation relied on `AccessGuard` plus an `organization_id = :org` predicate in every query
(ADR-0008). A query that forgets the predicate would leak another organization's data, and only review and tests
would catch it. The application connects as the schema owner, and owners bypass RLS.

**Decision.**
- Migration V8 creates a `NOLOGIN NOBYPASSRLS` role `fincore_app`, grants it table rights, and the connecting user
  is made a member so it can `SET ROLE` to it. `flyway_schema_history` is not granted.
- Every organization-scoped table gets a policy `tenant_isolation TO fincore_app` with
  `USING / WITH CHECK (organization_id = app_current_org())`, where `app_current_org()` reads the transaction-local
  setting `app.org_id` (a `STABLE` function, so the planner can still use indexes on `organization_id`).
  `organization` uses `id`; `import_file` checks its job; `audit_event` also accepts rows with no organization.
- `AccessGuard.require` checks membership and permission, then, inside the caller's transaction, runs
  `set_config('app.org_id', org, true)` and `SET LOCAL ROLE fincore_app`. Both vanish at commit or rollback, so a
  pooled connection never carries a tenant into the next request.
- `AccessGuard.authorize` checks without entering the context, for early rejection before a transaction is open
  (used by the import upload, which then calls `require` inside its transaction).
- `fincore.tenancy.require-transaction` (true in tests) fails any `require` made outside a transaction. With it,
  the full suite proves every tested tenant endpoint runs under RLS.

**Not covered (deliberately).** Work with no single tenant runs as the owner role and bypasses RLS: authentication,
organization creation and listing of one's organizations, the outbox worker and import processor, webhook delivery,
`REQUIRES_NEW` audit writes and the shared rate-limit table. `outbox_event` and `idempotency_record` have no policy.
These paths keep their explicit predicates and remain covered by review and tests.

**Consequences.**
- A forgotten predicate in a tenant request now returns only the current tenant's rows, and a cross-tenant
  insert fails with an RLS violation (`RowLevelSecurityIT`). The tenant role without a tenant sees nothing.
- Measured cost (ADR-0017): plans keep using `(organization_id, …)` indexes. Operators that are not `LEAKPROOF`
  (such as `ILIKE`) cannot be pushed into an index scan under RLS, so the description search lost its trigram index.
  V10 restores it with `transaction_ids_matching`, a `SECURITY DEFINER` function bound to `app_current_org()`.
- In production the application should connect as a non-superuser that owns nothing (migrations run with a
  separate owner account); the migration's `GRANT fincore_app TO CURRENT_USER` assumes the migrating user is the
  runtime user, which is true in the local stack only.
