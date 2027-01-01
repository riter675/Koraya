# KORAYA frontend — testing

All suites run against **synthetic data** and the **local** stack (`docker compose up` from the repository root:
PostgreSQL, Mailpit, backend). Nothing here may point at a shared or production backend: `seed-demo.mjs` refuses any
base URL that is not `localhost` / `127.0.0.1`.

| Suite | Command (in `frontend/`) | What it proves |
|---|---|---|
| Static | `npm run lint`, `npm run typecheck` | ESLint (Next core-web-vitals + TypeScript; bans `dangerouslySetInnerHTML`, `localStorage`, `sessionStorage`), strict TypeScript with `noUncheckedIndexedAccess` |
| Unit | `npm test` | Vitest + jsdom, 5 files / 47 tests: exact money (BigInt formatting, parsing, mixed-currency refusal, exact decimal JSON), session sealing (AES-256-GCM, tamper and wrong-key rejection), error mapping, permission list parity with the backend enum, CSV preview |
| BFF integration | `npm run test:bff` (dev server on :3000) | 28 checks against the real backend and Mailpit: register / verify / login, CSRF refusals, routing refusals, cookie flags, no token in any response, `myPermissions`, `NOT_FOUND` with trace id, path traversal, concurrent refresh without replay revocation, late-cookie cache, logout |
| E2E + accessibility | `npm run build && npm run e2e` | Playwright on the **production build** (`next start` on :3100, installed Chrome, no browser download), seeded by `tests/e2e/global-setup.ts`. Desktop and mobile projects; `ux.spec.ts` covers confirmations, filters kept in the URL and the import, expense and supplier journeys |
| Demo data | `npm run seed:demo > <file outside the repo>` | Creates one synthetic organization, two users, imports, a budget and a submitted expense; prints the generated test credentials to stdout only |

## E2E coverage

- Public home: states the product limits, illustration labelled as fictional, account-closure notice.
- Auth pages (`/login`, `/register`, `/forgot-password`) and the `/app` gate.
- Session: HttpOnly + SameSite=Lax cookie, empty `localStorage` / `sessionStorage`, no JWT in the page.
- Reconciliation: automatic run statistics, a person confirms the proposal with an amount difference, exceptions tab
  reached with the arrow key (ARIA tabs).
- Expense: approval over budget is refused until a justification is given; the override shows in the timeline.
- Expense form: a 9 876 543 XOF amount is stored and shown exactly.
- Route gate: a Finance manager opening the audit log sees "Accès réservé" and the page fires no 403.
- Every workspace screen as Owner (overview, reports, budgets, suppliers, expenses, transactions, imports, sources,
  members, settings, audit, API keys, webhooks).
- Mobile (Pixel 7 profile): no horizontal overflow on public, auth and main workspace pages; navigation drawer opens.

Accessibility: axe with WCAG 2.0/2.1/2.2 A and AA tags on every page above. **Any** violation fails the test (no
allow-list). Console: any CSP violation, uncaught error or `pageerror` fails the test.

## Last recorded run (2026-12-28, local, branch `feature/estuaire`)

| Suite | Result |
|---|---|
| ESLint / TypeScript | 0 errors (2 warnings in config files) |
| Vitest | 215 passed (30 files), theme contrast and `HoldButton` included |
| Playwright | 40 passed, in two runs: Personnel 20, Entreprise and public site 20 |
| `next build` | succeeded |

The two runs are separate on purpose: together they exceed the backend's login limits per address and per minute, and
the 429 answers fail tests that have nothing wrong. The backend and BFF suites were not run again: only the frontend
interface changed.

## Previous recorded run (2026-12-09, local)

| Suite | Result |
|---|---|
| ESLint | 0 errors, 0 warnings |
| TypeScript | 0 errors |
| Vitest | 47 passed (5 files) |
| BFF integration | 28/28 passed |
| Playwright | 14 passed (12 desktop, 2 mobile) |
| `next build` | succeeded, 40 routes |
| `npm audit --omit=dev` | 0 vulnerabilities |
| Backend `./gradlew test` (after the frontend-driven backend changes) | 160 tests, 0 failures, 0 errors |

## Not covered (yet)

- Automated visual regression (screenshots were reviewed manually during development).
- Screen-reader walkthroughs (axe covers rules, not the listening experience).
- Webhook delivery to a real receiver: the backend refuses non-public targets, and no external endpoint was called.
- MFA enrolment and MFA login end to end (needs a TOTP generator in the test). Not covered by any automated suite.
- Browsers other than Chrome.
