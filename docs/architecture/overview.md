# Architecture overview

```
                 HTTPS (TLS terminated at the reverse proxy)
                              │
             ┌────────────────▼─────────────────┐
             │  Spring Boot app (stateless)      │
             │  CorrelationIdFilter → BearerToken│
             │  Filter → controllers (/api/v1)   │
             │                                   │
             │  identity  organizations  audit   │
             │  financialdata imports transactions│
             │  reconciliation  notifications    │
             │  shared: outbox, idempotency,     │
             │          crypto, paging, errors   │
             │  OutboxScheduler (1 s poll)       │
             └───────┬──────────────────┬────────┘
                     │ JDBC (Hikari)    │ SMTP
              ┌──────▼──────┐     ┌─────▼──────┐
              │ PostgreSQL  │     │ mail relay │
              │ 17 + Flyway │     │ (mailpit in │
              └─────────────┘     │  dev)       │
                                  └────────────┘
```

## Modules

| Module | Owns tables | Responsibility |
|---|---|---|
| shared | `outbox_event`, `idempotency_record` | errors (RFC 9457), correlation id, crypto (AES-256-GCM field encryption, hashing, tokens), outbox, idempotency, paging, security filter chain |
| identity | `app_user`, `user_session`, `access_token`, `refresh_token`, `mfa_*`, `one_time_token` | registration, login, sessions, MFA, password reset |
| authorization | — | `Permission`/`Role` model, `AccessGuard` |
| organizations | `organization`, `organization_member`, `organization_invitation` | tenants, members, invitations |
| audit | `audit_event` (append-only) | recording and querying audit events |
| notifications | — | email templates and delivery via outbox |
| financialdata | `financial_source`, `financial_account` | banks/mobile-money/cash sources and accounts |
| imports | `import_job`, `import_file`, `import_error` | CSV/XLSX ingestion |
| transactions | `financial_transaction`, `transaction_category`, `transaction_comment`, `transaction_change` | registry, annotations, export |
| reconciliation | `reconciliation_run`, `reconciliation_match`, `reconciliation_exception` | matching engine and workflow |
| expenses | `supplier`, `expense`, `budget` | suppliers, expense approval workflow, recorded payments, budgets |
| reports | — (reads the tables above) | read-only aggregate reports, CSV/XLSX export |
| developer | `api_key`, `webhook_endpoint`, `webhook_delivery` | API keys and their authentication, webhook fan-out (`IntegrationEvents`), signed delivery, SSRF policy |

## Request lifecycle

1. `CorrelationIdFilter` accepts a safe `X-Request-Id` or generates a UUID; it goes to MDC, logs and the
   `traceId` of every problem response.
2. `BearerTokenFilter` hashes the token and loads the active session/user; no token → anonymous.
3. Controller validates the DTO (Jakarta Validation) and calls one application service method.
4. The service calls `AccessGuard.require(orgId, permission)`, does its work in one transaction, writes audit and
   outbox rows in that same transaction.
5. Exceptions map to `application/problem+json` with a stable `code` ([error catalog](../api/error-catalog.md)).

## Import flow

`POST /imports` (multipart) → validate size, detect type by magic bytes, hash, reject duplicate file →
store `import_job` + `import_file` + outbox `import.requested` → 202. The outbox handler locks the job, parses
(commons-csv / Apache POI streaming), normalises each row (dates, BigDecimal → minor units, currency), records row
errors, inserts transactions with `ON CONFLICT DO NOTHING` on external ref and fingerprint, and finishes as
`COMPLETED`, `COMPLETED_WITH_ERRORS` or `FAILED` (all-or-nothing unless `allowPartial=true`).

## Reconciliation flow

`POST /reconciliation/automatic` takes a statement account and a book account and a period, acquires a
transaction-scoped advisory lock for the pair, loads unreconciled candidates, runs `MatchingEngine` (pure domain
code), auto-confirms unambiguous EXACT matches, stores other proposals, and opens exceptions for lines left without a
candidate. Approve/reject/reverse lock the transactions in id order before changing state.
