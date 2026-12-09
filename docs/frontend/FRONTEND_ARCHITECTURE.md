# KORAYA frontend — architecture

Status: in force. Source of truth for how `frontend/` is organised. Decisions and the audit behind them:
[FRONTEND_AUDIT.md](FRONTEND_AUDIT.md).

## Runtime shape

```
Browser ──same origin──► Next.js (App Router, Node runtime)
                           ├─ src/proxy.ts            CSP nonce, /app gate, proactive token refresh
                           ├─ app/bff/auth/*          login · mfa · logout · session  (tokens stay here)
                           ├─ app/bff/api/[...path]   generic proxy /bff/api/v1/** → backend /api/v1/**
                           └─ pages (RSC + client islands)
                                     │ server-to-server, Bearer token from the sealed cookie
                                     ▼
                           Spring backend /api/v1 (CORS disabled, unchanged trust model)
```

* The browser never holds a backend token. It holds one sealed, HttpOnly cookie (`__Host-koraya-session` over
  HTTPS) and talks only to same-origin `/bff/**` routes.
* Backend CORS stays off: there is no cross-origin browser traffic to allow.
* All data fetching from the UI goes through the typed client (`src/lib/api/client.ts`) → `/bff/api/v1/...`.

## Source layout

| Path | Contents |
|---|---|
| `src/app/(public)` | Public website (home, product, security, pricing-free "contact" page) |
| `src/app/(auth)` | Sign in, MFA, register, verify email, password reset, invitation acceptance |
| `src/app/app` | Authenticated workspace; `app/[orgId]/...` for organization-scoped screens |
| `src/app/bff` | Route handlers of the BFF (server only) |
| `src/proxy.ts` | Next 16 Proxy (formerly middleware) |
| `src/lib/server` | Server-only modules (`import "server-only"`): env, sealing, session cookies, backend fetch, refresh, CSRF |
| `src/lib/api` | `schema.d.ts` generated from `docs/api/openapi.yaml`; typed client; query keys |
| `src/lib/formatting` | Money (BigInt, no floats), dates, references |
| `src/lib/errors` | `ApiError`, French messages keyed by backend error `code` |
| `src/lib/permissions` | Permission set built from the backend's `myPermissions` |
| `src/components/brand` | Modular Cube geometry (single source), logo lockups |
| `src/components/ui` | Primitives: Button, Field, Dialog, Table, Badge, Toast… |
| `src/components/finance` | Domain components (FinancialMetric, TransactionReference, ReconciliationStatus, …) |
| `src/features/*` | Screen-level modules per backend domain (imports, transactions, reconciliation, …) |
| `tests/unit`, `tests/e2e` | Vitest (+ Testing Library) and Playwright (+ axe) |

## Server and client components

* Pages are Server Components that render the frame (headings, layout); data-heavy, interactive areas are Client
  Components using TanStack Query against the BFF. Reason: every screen depends on the session, organization and
  permission state, which changes without navigation (organization switch, approvals); one fetch path (client →
  BFF) keeps cache invalidation, error handling and `traceId` reporting in one place.
* The session check that gates `/app` runs in `proxy.ts`; the backend authorizes each call anyway.

## State

| Kind | Where |
|---|---|
| Server data | TanStack Query. Keys start with `['org', orgId, domain, ...]` or `['me', ...]` |
| Current organization | URL segment `/app/[orgId]` (shareable, reload-safe). Switching navigates and **removes** all `['org', previousId]` queries |
| Forms | React Hook Form + Zod; money fields are strings parsed by `parseMoney` into BigInt minor units |
| Filters, pagination | URL search params (bookmarkable, back button works) |
| UI state | Local component state; no global store |

## Money

Integer minor units end to end (`amountMinor`, `currency`). `src/lib/formatting/money.ts` formats through `Intl`
with decimal strings built from BigInt, parses input without floats, refuses extra decimals, and refuses to add
different currencies. Totals per currency come from the backend (`FlowSummary.byCurrency`, reports); the UI never
converts currencies and never presents imported flows as a verified balance.

## Errors

`unwrap()` turns every non-2xx into `ApiError { status, code, traceId, fieldErrors, retryAfterSeconds }`. Screens
branch on `code`; `fieldErrors` map onto form fields; the `traceId` is shown with a copy action in error panels.
A 401 after the BFF's own refresh attempt means the session is gone: the app redirects to `/login?next=…`.

## Concurrency and retries

* `PATCH` on organizations, suppliers, expenses and webhooks sends `If-Match: <version>`; a
  `CONCURRENT_MODIFICATION` answer offers "reload and reapply".
* `POST` on imports, expenses and manual matches sends an `Idempotency-Key` generated once per user intent and
  reused on retry of the same submission.

## Builds

`output: "standalone"`, `poweredByHeader: false`, static security headers in `next.config.ts`, CSP per request in
`proxy.ts`. Bundler: Turbopack (Next 16 default).
