# ADR-0008 Tenant in the URL path

**Context.** Users can belong to several organizations. A tenant header (`X-Organization-Id`) is invisible in logs and
caches and easy to forget in clients; flat paths (`/transactions/{id}`) require a lookup to find the tenant first.

**Decision.** Tenant-scoped resources live under `/api/v1/organizations/{orgId}/…`. Every application service starts
with `AccessGuard.require(orgId, Permission.X)`, which returns **404** if the caller is not an active member (no
existence oracle) and **403** if the member lacks the permission. Every SQL statement filters by `organization_id`,
and composite foreign keys `(organization_id, id)` prevent a row in one tenant from referencing a row in another.

**Consequences.** Paths are longer than the spec's examples. Isolation is enforced at three levels (guard, query,
schema). PostgreSQL Row-Level Security is planned as a fourth level (Phase 10) but is **not** active today.
