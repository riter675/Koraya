# KORAYA — frontend

*Finance. Connected. Controlled.* Next.js App Router frontend for the KORAYA backend (`../`): imports of bank and
mobile-money statements, reconciliation with human validation, expense approval, budgets, reports, audit, API keys
and webhooks. It never executes payments and never shows a "balance": only imported flows, named as such.

## Stack

Next.js 16 (App Router, Turbopack), React 19, strict TypeScript, Tailwind CSS v4, TanStack Query, React Hook Form +
Zod, Recharts, Lucide. API types are generated from `../docs/api/openapi.yaml` (`openapi-typescript`), calls go
through `openapi-fetch`.

## Architecture in one paragraph

The browser never holds a token. A **BFF** inside this app (`src/app/bff`) logs in against the backend, keeps the
tokens in a sealed AES-256-GCM HttpOnly cookie and proxies `/bff/api/v1/**` to the backend with CSRF checks, header
filtering, size and time limits. `src/proxy.ts` sets a nonce-based CSP, gates `/app`, and refreshes the access token
before expiry (single-flight, so the backend's refresh-replay protection never revokes a session). Details:
`../docs/frontend/`.

## Run locally

Prerequisites: Node 22+, Docker. From the repository root start the backend stack, then:

```powershell
cd frontend
npm ci
Copy-Item .env.example .env.local   # then set KORAYA_SESSION_SECRET to a random 32-byte base64 value
npm run dev                          # http://localhost:3000
```

E-mails (verification, reset, invitations) land in Mailpit: http://localhost:8025.

Optional synthetic demo organization (prints test credentials to stdout; keep the file outside the repository):

```powershell
npm run seed:demo > $env:TEMP\koraya-demo.json
```

## Scripts

| Script | Purpose |
|---|---|
| `dev`, `build`, `start` | Next.js |
| `lint`, `typecheck`, `test`, `check` | ESLint, `tsc --noEmit`, Vitest, all three |
| `test:bff` | BFF integration checks against the running dev server and local backend |
| `e2e` | Playwright + axe on the production build (run `build` first) |
| `e2e:ios` | The iPhone checks and the same journeys in WebKit, Safari's engine (`docs/frontend/IPHONE.md`) |
| `seed:demo` | Synthetic demo data through the BFF |
| `api:types` | Regenerate `src/lib/api/schema.d.ts` from the OpenAPI contract |

## Environment

See `.env.example` (placeholders only). `KORAYA_API_URL` is used server-side only; `KORAYA_PUBLIC_ORIGIN` drives
the CSRF origin check, `__Host-` cookies and HSTS (when HTTPS); `KORAYA_TRUST_PROXY=true` only behind a trusted
reverse proxy.

## Documentation

`../docs/frontend/`: `FRONTEND_AUDIT`, `FRONTEND_ARCHITECTURE`, `DESIGN_SYSTEM`, `API_INTEGRATION`,
`AUTHENTICATION_SECURITY`, `TESTING`, `IMPLEMENTATION_STATUS`.
