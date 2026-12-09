# KORAYA frontend — implementation status

State on 2026-12-09. Every screen calls the real backend through the BFF; no endpoint, figure or status is mocked.

| Phase | Scope | Status |
|---|---|---|
| 1 | Audit and architecture | Done — `FRONTEND_AUDIT.md`, `FRONTEND_ARCHITECTURE.md`, `API_INTEGRATION.md` |
| 2 | Brand and foundations | Done — tokens, fonts, cube mark and lockups, UI primitives, finance components |
| 3 | BFF, auth, organizations | Done — sealed HttpOnly session, CSRF, single-flight refresh, login + MFA, register, e-mail verification, password reset, invitations, organization creation / settings (If-Match, history), members, account security |
| 4 | Sources, imports, transactions | Done — sources and accounts, CSV/XLSX import with local preview and column mapping, import detail and row errors, transactions with filters, annotation, categories, CSV export |
| 5 | Reconciliation | Done — automatic run, proposals (confirm / reject), confirmed matches (reverse with reason), exceptions (resolve), manual pairing with exact difference and Idempotency-Key |
| 6 | Suppliers, expenses, budgets | Done — suppliers (create, edit with If-Match, archive), expenses (draft, edit, submit, approve with budget-overrun justification, reject, cancel, record payment with an optional imported debit as evidence), budgets (create, archive, consumption / commitment gauge) |
| 7 | Reports, audit, API keys, webhooks | Done — cash-flow chart + table, expenses / revenue by category, reconciliation report, CSV / Excel export; audit log with filters; API keys (scopes from the backend catalog, shown-once secret, revoke); webhooks (create, edit, enable / disable, test, rotate secret, deliveries, redeliver, delete) |
| — | Organization overview | Done — work queues (proposals, exceptions, expenses to approve, payments to record), month flows from the cash-flow report (internal books excluded), recent imports |
| 8 | Public website | Done — single page: product, explicit limits, security controls, account-closure notice |
| 9 | Hardening | Done — see `TESTING.md` for the recorded results |

## Backend changes made for the frontend

- `OrganizationView.myPermissions` (computed from the role matrix) — `OrganizationIT` asserts it.
- `FORWARD_HEADERS_STRATEGY` (`none` by default, `native` in `docker-compose.yml`) so per-IP rate limits and audit
  see the browser's address behind the BFF.
- Expense approval body renamed `ApproveRequest` → `ExpenseApproveRequest`: two DTOs shared the simple name, so the
  OpenAPI export described only one of them and the generated client typed expense approval with the
  reconciliation body. JSON shape unchanged. `docs/api/openapi.yaml` re-exported.

## Known gaps and decisions needing input

- **Budget edit**: the API has no update endpoint; the screen says so and offers archive + recreate.
- **TOTP enrolment** shows the secret as text; no QR code (would need a QR dependency). Decision pending.
- **Transactions summary** (`/transactions/summary`) has no `includeInternalBooks` flag: without an account filter it
  adds statement and book lines. The transactions page says so; the overview uses the cash-flow report instead. A
  backend flag would remove the caveat.
- **Backend messages in English** reach the UI in two places, mapped to French where known: webhook disable reasons
  and the generic `detail` of unknown error codes.
- **Mobile money / bank connectors** do not exist by design (file imports only); the public page states it.
- **Not deployed.** No hosting, domain or production secrets were configured.
