# ADR-0004 Spring JDBC instead of JPA

**Context.** The spec names JPA. The critical code paths, however, rely on PostgreSQL features that JPA hides or
fights: `INSERT … ON CONFLICT DO NOTHING` for duplicate detection and idempotency, `FOR UPDATE SKIP LOCKED` for the
outbox, ordered `FOR UPDATE` row locks for reconciliation, advisory locks, partial unique indexes, and append-only
tables protected by triggers. Lazy loading and dirty checking also make it easy to write a fact the trigger rejects.

**Decision.** Use `JdbcClient` / `NamedParameterJdbcTemplate` with explicit SQL in `infrastructure` repositories or
application services. Schema is owned by Flyway migrations, never generated.

**Consequences.** More SQL to write; every query is visible and reviewable, and every query takes `organization_id`
explicitly. No N+1 surprises. Mapping is manual (Kotlin data classes). If the team prefers JPA later, the
module boundaries allow switching per module.
