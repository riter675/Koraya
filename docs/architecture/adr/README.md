# Architecture Decision Records

Format: context → decision → consequences. Status is *Accepted* unless noted.

| ADR | Decision |
|---|---|
| [0001](0001-modular-monolith.md) | Modular monolith with layer rules enforced by ArchUnit |
| [0002](0002-registry-not-ledger.md) | Transactions are an imported registry, not a ledger; no money movement |
| [0003](0003-opaque-sessions.md) | Opaque, DB-validated access tokens instead of JWT |
| [0004](0004-jdbc-not-jpa.md) | Spring JDBC (`JdbcClient`) instead of JPA/Hibernate |
| [0005](0005-rate-limiter-in-memory.md) | *Superseded by 0015.* In-memory rate limiter; DB lockout is the durable control |
| [0006](0006-import-file-storage.md) | Import files stored in PostgreSQL `bytea`, bounded at 10 MB |
| [0007](0007-four-eyes-reconciliation.md) | Four-eyes rule for manual matches with an amount difference |
| [0008](0008-tenant-in-path.md) | Tenant carried in the URL path, checked by `AccessGuard` |
| [0009](0009-invitation-based-membership.md) | Members join through invitations, never by direct insertion |
| [0010](0010-outbox-and-idempotency.md) | Transactional outbox and database idempotency keys |
| [0011](0011-expense-approval-and-budgets.md) | Expense four-eyes approval, recorded (never executed) payments, budget override |
| [0012](0012-reporting.md) | Reports computed on read, labelled as unverified, per currency, export audited |
| [0013](0013-api-keys-and-webhooks.md) | API keys bound to a person and an organization; signed webhooks through the outbox with SSRF checks |
| [0014](0014-row-level-security.md) | PostgreSQL row-level security entered by `AccessGuard` as a second tenant barrier |
| [0015](0015-shared-rate-limiter.md) | Rate limits shared by all instances through an UNLOGGED PostgreSQL table |
| [0016](0016-malware-scanning-and-tracing.md) | ClamAV INSTREAM scanning that fails closed; OpenTelemetry tracing, export opt-in |
| [0017](0017-performance-baseline.md) | Performance measured on synthetic volume; findings and fixes recorded |
| [0018](0018-audit-coverage-and-retention.md) | Audit coverage checked against every state-changing endpoint; daily retention purge; guarded audit purge |
| [0019](0019-data-subject-rights.md) | Self-service personal data export; account closure by anonymisation, refused for a sole owner |
| [0020](0020-least-privilege-database-runtime.md) | Schema owner for migrations only; the pool uses a non-owner login acting as tenant or system role; outbox under RLS |
| [0021](0021-envelope-encryption.md) | Envelope encryption: KEKs from the secret manager wrap stored data keys; values bound to their row; online rotation and re-encryption |
| [0022](0022-transit-key-encryption.md) | Key-encryption keys in OpenBao/Vault Transit (derived, non-exportable key checked at startup); automatic migration and re-wrap on rotation |
| [0023](0023-mobile-client.md) | Expo mobile client on the bearer flow; encrypted, scanned expense receipts; opt-in push via Expo with generic texts only |
| [0026](0026-product-intelligence.md) | Deterministic help (columns reused, first steps, month review, reminders), per-space flags, and usage measured only with each person's agreement |
