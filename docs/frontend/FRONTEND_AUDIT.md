# KORAYA frontend — repository audit

Date: 2026-12-09. Scope: repository `riter675/Koraya` at the commit preceding the frontend work.

## 1. Repository findings

| Item | Finding |
|---|---|
| Existing frontend | None. No `package.json`, no assets, no brand files (no logo vector in the repository). |
| Backend | Kotlin 2.3 / Spring Boot 4.1 / JDK 21, PostgreSQL 17, Flyway V1–V12, 160 tests (`./gradlew build`). |
| API contract | `docs/api/openapi.yaml` (OpenAPI 3.1, 78 paths / 91 operations), exported by `FoundationTest` from the running application, so it matches the code. |
| Errors | RFC 9457 `application/problem+json` with stable `code`, `traceId` and field `errors`; catalog in `docs/api/error-catalog.md`. |
| CORS | Disabled (`SecurityConfig`: `.cors { it.disable() }`). The API is meant to be called by one origin or server-side. |
| Deployment | `docker-compose.yml`: postgres, mailpit (dev email), optional clamav, app on `127.0.0.1:8080`. No reverse proxy, no TLS (expected at the edge). |
| CI | `.github/workflows/ci.yml`: Gradle build/tests, gitleaks, Trivy. No frontend job yet. |
| Toolchain available | Node 26.14, npm 11.21, Docker Desktop. |

## 2. Actual backend capabilities (what the UI may show)

| Domain | Operations available | Not available (the UI must not fake them) |
|---|---|---|
| Identity | register (anti-enumeration 202), verify email, resend, login (`AUTHENTICATED` or `MFA_REQUIRED`), MFA verify (TOTP or recovery code), refresh (rotating, reuse revokes session), logout, sessions list/revoke, password change/reset, TOTP enroll/activate/disable, recovery codes regenerate, `GET /me` | profile edit (name, phone), email change, avatar |
| Privacy | `GET /me/data-export`, `POST /me/close` | admin-initiated closure, undo |
| Organizations | create, list mine (with `myRole`, `myPermissions`), get, update (If-Match), history, members, invite, change role, revoke, invitations list/revoke, accept invitation | delete organization, transfer as a single action (done by promoting then leaving) |
| Sources / accounts | list, create | update, archive (no endpoint) |
| Imports | multipart upload (CSV/XLSX, 10 MB, 100 000 rows, mapping JSON, `allowPartial`, Idempotency-Key), list, get, row errors, retry FAILED | server-side preview of a file before import |
| Transactions | list (filters, page/size ≤ 200), summary, get (with history and comments), category (versioned), internal reference (versioned), comment, CSV export (streamed) | editing imported facts (by design) |
| Categories | list, create | rename, delete |
| Reconciliation | automatic run, run get, matches list/get, manual match (Idempotency-Key), approve, reject, reverse, exceptions list/resolve | bulk approval |
| Suppliers | list, get, create, update (If-Match), archive | — |
| Expenses | list, get, create, update draft, submit, approve, reject, cancel, record payment (never executed) | payment execution (out of scope by design, ADR-0002) |
| Budgets | list (with live consumption), get, create, archive | update (no endpoint) |
| Reports | cash-flow, expenses-by-category, revenue-by-category, reconciliation; CSV/XLSX export | — |
| Audit | events list/get (AUDIT_READ) | — |
| Developer | catalog, API keys list/get/create/revoke, webhooks CRUD, ping, rotate secret, deliveries, redeliver | sandbox organizations |
| Notifications | email only | in-app notifications |

Backend changes made for the frontend (small, documented):
1. `OrganizationView.myPermissions` — the permissions of the caller's role, computed from the authoritative
   `Role` matrix, so the UI never duplicates it. Tested in `OrganizationIT`.
2. `server.forward-headers-strategy` configurable (`FORWARD_HEADERS_STRATEGY`). Behind the BFF every request would
   otherwise come from one address and the per-IP limits (login, registration) would become global.

## 3. Architecture recommendation

Next.js (App Router) + React + TypeScript strict in `/frontend`, same repository (one contract, one CI).

* **Backend-for-Frontend** inside Next.js Route Handlers: the browser only talks to the Next.js origin. Tokens never
  reach browser JavaScript (see `AUTHENTICATION_SECURITY.md`). Backend CORS stays disabled.
* **Typed API**: `openapi-typescript` generates `src/lib/api/schema.d.ts` from `docs/api/openapi.yaml`;
  `openapi-fetch` (2 kB, same author) performs typed calls against the BFF proxy (`/bff/api/v1/...`).
* **Server state**: TanStack Query, every organization-scoped key starts with `['org', orgId]`; switching organization
  clears the cache of the previous one.
* **Forms**: React Hook Form + Zod for multi-field forms; the server remains the validator of record (its
  `errors[]` are mapped back to fields).
* **Charts**: Recharts, with a data table alternative for every chart.
* Styling: Tailwind CSS v4 with KORAYA tokens declared in CSS (`@theme`); bespoke components, no UI kit.

Pinned versions (checked against the npm registry on 2026-12-09): next 16.5.1, react 19.3.1, typescript 5.9.3
(TypeScript 7 is not yet supported by openapi-typescript), tailwindcss 4.3.5, @tanstack/react-query 5.108.7,
react-hook-form 7.93.0, zod 4.6.7, recharts 3.11.3, lucide-react 1.89.0, vitest 5.1.2, @playwright/test 1.65.2.

## 4. API integration map (routes → screens)

| Screen | Endpoints |
|---|---|
| Sign-in, MFA, sign-up, verify, reset | BFF `/bff/auth/*` → `/auth/login`, `/auth/mfa/verify`, `/auth/register`, `/auth/email/verify(/resend)`, `/auth/password/reset(/confirm)` |
| Organization picker / creation | `GET/POST /organizations`, `POST /invitations/accept` |
| Dashboard | `transactions/summary`, `reports/cash-flow`, `reports/reconciliation`, `expenses?status=SUBMITTED`, `budgets`, `imports` |
| Sources & accounts | `sources`, `accounts` |
| Imports | `imports` (multipart), `imports/{id}`, `imports/{id}/errors`, `imports/{id}/retry` |
| Transactions | `transactions`, `transactions/{id}`, `.../category`, `.../reference`, `.../comments`, `transactions/export`, `categories` |
| Reconciliation | `reconciliation/automatic`, `runs/{id}`, `matches`, `matches/{id}/approve|reject|reverse`, `exceptions`, `exceptions/{id}/resolve` |
| Suppliers / expenses / budgets | `suppliers`, `expenses` (+ actions), `budgets` |
| Reports | `reports/*`, `reports/{report}/export` |
| Governance | `members`, `invitations`, `history`, `audit/events` |
| Developer | `developer/catalog`, `api-keys`, `webhooks`, `webhooks/{id}/deliveries` |
| Personal settings | `/me`, `/auth/sessions`, `/auth/mfa/*`, `/auth/password/change`, `/me/data-export`, `/me/close` |

## 5. Authentication strategy (summary)

Sealed HttpOnly cookie (AES-256-GCM, key from `KORAYA_SESSION_SECRET`) holding the backend access and refresh
tokens; `SameSite=Strict`, `Secure` in production, path `/`. Mutations through the BFF require same-origin `Origin`
and a custom header (CSRF defence in depth). Refresh happens server-side with single-flight per refresh token and a
short result cache, because the backend revokes the whole session when a spent refresh token is replayed.
Constraint: single BFF instance (or sticky sessions) until a shared store is introduced. Full rationale in
`AUTHENTICATION_SECURITY.md`.

## 6. Security decisions

* No token in `localStorage`, `sessionStorage`, URLs or logs; the BFF strips tokens from every response it relays.
* Generic proxy restricted to `/api/v1/**`, refusing the token-bearing auth endpoints (handled by dedicated handlers).
* Strict Content-Security-Policy with per-request nonce; `frame-ancestors 'none'`; no `dangerouslySetInnerHTML`.
* Redirect targets after login are validated as same-origin relative paths.
* Permission-aware UI from `myPermissions`; the backend remains the only authority (403/404 handled everywhere).

## 7. UX architecture

Application shell with a midnight institutional rail (organization switcher, domains: Vue d'ensemble, Données
financières, Finance d'entreprise, Analyse, Gouvernance), a workspace on ice-gray, editorial section headers. French
interface (`fr-TG` locale, XOF without decimals). Public site in the same design language, secondary to the
application.

## 8. Risks and open questions

| Risk | Handling |
|---|---|
| Refresh-token replay revokes sessions on concurrent refreshes | single-flight + result cache in the BFF; multi-instance needs a shared store (documented) |
| No file preview endpoint | CSV headers previewed locally in the browser (never uploaded twice); XLSX mapped by typed header names |
| No update endpoints for sources, accounts, budgets, categories | UI offers create/archive only and says so |
| Offset pagination with full counts | acceptable at SME volume; pagination is isolated in one hook to allow a later cursor migration |
| Logo vector absent | an original SVG of the Modular Cube is drawn for this repository; final artwork and trademark search pending |
| Fonts | loaded through `next/font` (self-hosted at build time); licences: SIL OFL 1.1 for all four families |

## 9. Implementation phases

1. Audit and architecture (this document). 2. Brand, tokens, components, shell. 3. BFF, authentication, organization
context. 4. Sources, imports, transactions. 5. Reconciliation workspace. 6. Suppliers, expenses, budgets.
7. Reports, audit, developer platform. 8. Public site. 9. Hardening: lint, types, unit/component/E2E, axe, responsive
and visual review. Status per feature: `IMPLEMENTATION_STATUS.md`.
