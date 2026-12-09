# ADR-0001 Modular monolith

**Context.** One small team, one PostgreSQL database, strong consistency needs (an import, its audit event and its
outbox event must commit together). Microservices would force distributed transactions or sagas for no benefit at
this scale.

**Decision.** A single Spring Boot application split into modules under `com.fincore.*` (identity, organizations,
authorization, financialdata, imports, transactions, reconciliation, audit, notifications, shared). Inside a module:
`domain` (pure Kotlin), `application` (use cases, transactions), `infrastructure` (JDBC, files, SMTP), `api`
(controllers, DTOs). `ArchitectureTest` (ArchUnit) fails the build when `domain` depends on Spring or other layers,
when `application` depends on `api`, or when modules form cycles.

**Consequences.** One deployable, one transaction boundary. Module boundaries are enforced by tests, not by the
network; extracting a module later means replacing in-process calls with the outbox events that already exist.
