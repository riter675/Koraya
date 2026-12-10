# Fintech Core

Multi-tenant backend for SME financial operations (Togo / UEMOA): identity with MFA, organizations and roles,
CSV/XLSX statement import, a registry of imported transactions, bank reconciliation, suppliers/expenses/budgets, and reports (cash flow, spending and revenue by category,
reconciliation status) with CSV/XLSX export, and a developer platform (scoped API keys, signed webhooks).

**It does not move money.** Transactions are imported facts, not ledger entries (ADR-0002).

Kotlin 2.3 · Spring Boot 4.1 · JDK 21 · PostgreSQL 17 · Flyway · Testcontainers · springdoc OpenAPI.

## Quick start
Step-by-step local setup of the API and the web app (in French): [docs/INSTALLATION.md](docs/INSTALLATION.md).
Web frontend (Next.js, BFF): [frontend/README.md](frontend/README.md).

```bash
./gradlew build                      # compile + 194 tests (requires Docker)
./gradlew perfTest                   # optional: 1 M synthetic rows, plans + latencies -> build/perf/report.md (~4 min)
cp .env.example .env                 # fill POSTGRES_PASSWORD and CRYPTO_KEY_K1
./gradlew bootJar && docker compose up -d --build
open http://127.0.0.1:8080/swagger-ui.html   # API; emails at http://127.0.0.1:8025
```

## Documentation
| Topic | File |
|---|---|
| Status, test evidence, gaps | [docs/implementation/PROGRESS.md](docs/implementation/PROGRESS.md) |
| Assessment and plan | [PROJECT_ASSESSMENT](docs/implementation/PROJECT_ASSESSMENT.md), [IMPLEMENTATION_PLAN](docs/implementation/IMPLEMENTATION_PLAN.md) |
| Architecture and ADRs | [docs/architecture](docs/architecture/overview.md), [ADRs](docs/architecture/adr/README.md) |
| API | [openapi.yaml](docs/api/openapi.yaml), [authentication](docs/api/authentication.md), [webhooks and API keys](docs/api/webhooks.md), [error catalog](docs/api/error-catalog.md) |
| Engineering status | [final report](docs/engineering/FINAL_ENGINEERING_REPORT.md), [baseline](docs/engineering/ENGINEERING_BASELINE.md), [remediation plan](docs/engineering/REMEDIATION_PLAN.md) |
| Security | [threat model](docs/security/threat-model.md), [hardening](docs/security/SECURITY_HARDENING.md), [tenant isolation](docs/security/TENANT_ISOLATION.md) |
| Operations | [runbook](docs/operations/runbook.md), [single-host demo deployment](docs/operations/DEPLOY_SINGLE_HOST.md), [production architecture](docs/operations/PRODUCTION_ARCHITECTURE.md), [disaster recovery](docs/operations/DISASTER_RECOVERY.md), [observability](docs/operations/OBSERVABILITY.md), [load testing](docs/operations/LOAD_TESTING.md) |
| Mobile app (Android / iOS) | [mobile/README.md](mobile/README.md), [ADR-0023](docs/architecture/adr/0023-mobile-client.md) |
| Testing | [strategy](docs/testing/strategy.md) |
| Compliance | [readiness](docs/compliance/COMPLIANCE_READINESS.md), [data protection](docs/compliance/data-protection.md) |

**Not deployed and not production-ready yet:** the remaining prerequisites (hosting, legal review, remote backups,
alert routing, penetration test) are listed in the [remediation plan](docs/engineering/REMEDIATION_PLAN.md).
