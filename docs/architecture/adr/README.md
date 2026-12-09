# Architecture Decision Records

Format: context → decision → consequences. Status is *Accepted* unless noted.

| ADR | Decision |
|---|---|
| [0001](0001-modular-monolith.md) | Modular monolith with layer rules enforced by ArchUnit |
| [0002](0002-registry-not-ledger.md) | Transactions are an imported registry, not a ledger; no money movement |
| [0003](0003-opaque-sessions.md) | Opaque, DB-validated access tokens instead of JWT |
| [0004](0004-jdbc-not-jpa.md) | Spring JDBC (`JdbcClient`) instead of JPA/Hibernate |
| [0005](0005-rate-limiter-in-memory.md) | In-memory rate limiter for now; DB lockout is the durable control |
| [0006](0006-import-file-storage.md) | Import files stored in PostgreSQL `bytea`, bounded at 10 MB |
| [0007](0007-four-eyes-reconciliation.md) | Four-eyes rule for manual matches with an amount difference |
| [0008](0008-tenant-in-path.md) | Tenant carried in the URL path, checked by `AccessGuard` |
| [0009](0009-invitation-based-membership.md) | Members join through invitations, never by direct insertion |
| [0010](0010-outbox-and-idempotency.md) | Transactional outbox and database idempotency keys |
| [0011](0011-expense-approval-and-budgets.md) | Expense four-eyes approval, recorded (never executed) payments, budget override |
| [0012](0012-reporting.md) | Reports computed on read, labelled as unverified, per currency, export audited |
| [0013](0013-api-keys-and-webhooks.md) | API keys bound to a person and an organization; signed webhooks through the outbox with SSRF checks |
