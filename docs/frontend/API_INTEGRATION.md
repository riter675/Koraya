# KORAYA frontend — API integration

## Contract

* Single source: `docs/api/openapi.yaml`, exported by the backend test suite (`FoundationTest` writes
  `build/openapi/openapi.yaml`; it is copied over after a backend change).
* `npm run api:types` regenerates `frontend/src/lib/api/schema.d.ts` with `openapi-typescript` 7.13.
* The spec does not mark response properties `required`, so generated fields are optional. Screens treat a missing
  field as "not provided" and never substitute invented values.

## Transport

| Call | Path from the browser | Backend |
|---|---|---|
| Typed JSON calls | `api.GET("/api/v1/...")` → `/bff/api/v1/...` | `/api/v1/...` |
| Multipart upload (imports) | `bffFetch("/api/v1/organizations/{id}/imports", FormData)` | same |
| File exports (CSV/JSON) | `downloadFile("/api/v1/.../export?...")` | same |
| Sign in / MFA / sign out / who am I | `/bff/auth/login`, `/bff/auth/mfa`, `/bff/auth/logout`, `/bff/auth/session` | `auth/login`, `auth/mfa/verify`, `auth/logout`, `me` |

The generic proxy refuses `auth/login`, `auth/mfa/verify`, `auth/refresh`, `auth/logout` (they would expose or
bypass tokens) and allows anonymous calls only to `auth/register`, `auth/email/verify[/resend]`,
`auth/password/reset[/confirm]`.

Forwarded request headers: `Content-Type`, `Accept`, `If-Match`, `If-None-Match`, `Idempotency-Key`, plus
`X-Request-Id` (generated if absent), `User-Agent` and, only when `KORAYA_TRUST_PROXY=true`, the client address in
`X-Forwarded-For`. Relayed response headers: `Content-Type`, `Content-Disposition`, `ETag`, `Retry-After`,
`X-Request-Id`, `Location`, `Idempotent-Replayed`. Responses are `Cache-Control: no-store`.

Body limit at the BFF: 12 MB (backend file limit 10 MB + multipart overhead). Timeouts: 30 s, 120 s for imports
and exports.

## Response shapes the UI relies on

* Lists: `PageResponse { items, page, size, totalItems, totalPages }`; `size` ≤ 200.
* Organization: `myRole` and `myPermissions` (added for the frontend; sorted permission names of the caller's role).
* Transactions: `amountMinor` (int64) + `currency` + `direction` (`CREDIT`/`DEBIT`).
* Flow summary: `nature: "IMPORTED_FLOWS_NOT_A_VERIFIED_BALANCE"`, `byCurrency[]` with credits, debits, net flow.
* Errors: RFC 9457 with `code`, `traceId`, optional `errors` (field map). Catalogue: `docs/api/error-catalog.md`.

## Query keys

```
['me']                                   profile
['orgs']                                 organizations of the caller
['org', orgId]                           organization detail (+ permissions)
['org', orgId, 'transactions', filters]  and likewise per domain
```

Switching organization removes every `['org', previousOrgId, ...]` entry so no data of one organization renders
under another.

## Capabilities the backend does not offer (not simulated in the UI)

Editing sources, accounts, budgets and categories after creation; editing the profile; notifications inbox;
sandbox organizations; server-side preview of an import file (CSV headers are previewed locally in the browser;
XLSX mapping is entered by column letter/name). These screens show what exists and say what does not.
