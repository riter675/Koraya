# KORAYA frontend — authentication and security

## Session model

| Item | Where it lives | Lifetime |
|---|---|---|
| Access token (opaque, 15 min) | Sealed cookie, server-side use only | refreshed ~60 s before expiry |
| Refresh token (rotating) | Same sealed cookie | backend decides; cookie max-age 14 days |
| MFA challenge token | Separate sealed cookie `koraya-mfa`, SameSite=Strict | until the challenge expires |

Cookie: `HttpOnly`, `Path=/`, `SameSite=Lax`, `Secure` and the `__Host-` prefix when `KORAYA_PUBLIC_ORIGIN` is
HTTPS. Sealing: AES-256-GCM, random 96-bit IV, key `KORAYA_SESSION_SECRET` (≥ 32 random bytes, base64). Tampered
or foreign cookies are ignored. Rotating the secret signs everybody out.

SameSite is **Lax**, not Strict, so links in the backend's e-mails (invitation acceptance) open signed in. CSRF
does not rely on SameSite alone (below).

Nothing token-shaped is ever in the page: no `localStorage`/`sessionStorage` (lint rule), no token in JSON returned
to the browser (the login, MFA and session handlers answer only `{ status }` / `{ authenticated, user }`).

## Refresh and the replay trap

The backend rotates refresh tokens and revokes the whole session when a spent one is presented again. Parallel
requests from one tab can carry the same expiring cookie. Mitigations:

1. `proxy.ts` refreshes before rendering a page when the token is within 60 s of expiry, and sets the cookie on
   that response (Server Components cannot set cookies; a refresh whose result is not stored would make the next
   one a replay).
2. In-process single-flight keyed by a hash of the refresh token, plus a 60 s result cache so late requests that
   still carry the old cookie receive the new tokens instead of replaying.
3. A 5xx on refresh keeps the current cookie (no sign-out on a transient outage).

Limit: the single-flight is per Node process. Running several BFF instances requires sticky sessions (by cookie)
or moving this state to a shared store. Documented as a deployment constraint.

## CSRF

Mutations through `/bff/**` require both:
* `X-Koraya-Csrf: 1` (custom header: cross-site forms and simple requests cannot send it), and
* `Origin` equal to `KORAYA_PUBLIC_ORIGIN` (or the request's own origin); without `Origin`,
  `Sec-Fetch-Site: same-origin`.

## Content Security Policy

Per request, from `proxy.ts`: `default-src 'self'`; scripts by nonce + `'strict-dynamic'` (no `unsafe-inline`,
`unsafe-eval` only in development); styles by nonce, `style-src-attr 'unsafe-inline'` for computed inline sizes
(charts); `connect-src 'self'`; `object-src 'none'`; `frame-ancestors 'none'`; `form-action 'self'`;
`base-uri 'self'`. Static headers: `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy:
strict-origin-when-cross-origin`, restrictive `Permissions-Policy`, `COOP: same-origin`. Fonts are self-hosted by
`next/font` (no third-party origin). `Strict-Transport-Security: max-age=63072000; includeSubDomains` is added by
`proxy.ts` only when `KORAYA_PUBLIC_ORIGIN` is HTTPS (same switch as the `__Host-` cookies).

Verified on the production build (`next start`): the E2E suite fails on any CSP violation or uncaught error in the
console, and passed. In development the Next.js dev overlay injects a style element without nonce; the resulting
console violations are a dev-only artefact.

## Token-bearing URLs

E-mail links carry one-time tokens in the query string (`/verify-email`, `/reset-password`,
`/invitations/accept`). Those pages send no referrer (`referrer: no-referrer`). Verification and reset pages read
the token once and remove it from the address bar with `history.replaceState`. The invitation page keeps it until
the invitation is accepted, because a visitor who is not signed in goes through `/login?next=…` and must come back
with it; it is removed right after acceptance.

## Client address and rate limits

The backend rate-limits per IP. Behind the BFF every call would come from the BFF's address, so the BFF forwards
the browser's address in `X-Forwarded-For` and the backend runs with `FORWARD_HEADERS_STRATEGY=native` (set in
`docker-compose.yml`; Tomcat trusts the header only from internal addresses). The BFF itself only trusts an
incoming `X-Forwarded-For` when `KORAYA_TRUST_PROXY=true` (it sits behind a trusted reverse proxy).

## Authorization in the UI

Controls are shown from the organization's `myPermissions` (backend-computed). This is presentation only: every
call is authorized by the backend, and a `FORBIDDEN` answer is handled as a normal error.

Route gate: `AppShell` maps the current path to its navigation entry (`routeRequirement` in `nav.ts`). A page whose
permissions the member lacks renders an "Accès réservé" notice and fires no request (no pointless 403, which the
backend would also record as a denied access). While permissions load, protected pages show a skeleton.

Secrets shown once (API keys, webhook signing secrets, recovery codes) live only in component state, never in the
query cache, web storage or the URL, and disappear when their dialog closes.

## Account security screens

Profile edit (name, phone), sessions list and revoke, password change, TOTP enrol (QR code drawn locally as SVG by
`qrcode.react`, never by a remote image service, since the otpauth URI holds the secret; the key stays masked until
revealed) / activate / disable, recovery codes regeneration, personal
data export and account closure (`FERMER MON COMPTE` + password + TOTP code when enabled). Recovery codes are shown
once, never stored by the frontend.
