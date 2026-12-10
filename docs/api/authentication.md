# Authentication

All endpoints are under `/api/v1`. Tokens are opaque (not JWT) — see ADR-0003.

## Registration and verification

1. `POST /auth/register` `{email, password, firstName, lastName, phone?}` → **202** always (even if the email
   exists; anti-enumeration). A verification email is sent through the outbox.
2. `POST /auth/email/verify` `{token}` → 200. Token valid 24 h, single use, stored hashed.
3. `POST /auth/email/verify/resend` `{email}` → 202 always.

Password policy (NIST SP 800-63B style): 12–128 characters, at least 4 distinct characters, not containing the email
local part, not in the built-in list of common passwords (a short list — a breached-password check is not
implemented). Hash: Argon2id (BouncyCastle), parameters in `fincore.identity.argon2`.

## Login

`POST /auth/login` `{email, password}`:

* No MFA → 200 `{status: "AUTHENTICATED", accessToken, refreshToken, …}`.
* MFA enabled → 200 `{status: "MFA_REQUIRED", mfaToken, mfaTokenExpiresAt}`; then `POST /auth/mfa/verify`
  `{mfaToken, code}` or `{mfaToken, recoveryCode}` (challenge valid 5 min, 5 attempts).
* Unverified email → 403 `EMAIL_NOT_VERIFIED`. Wrong credentials → 401 `INVALID_CREDENTIALS` (same answer for
  unknown email; a dummy hash is computed to keep timing similar).
* 5 failures lock the account for 15 min, doubling per further block, capped at 24 h; while locked, login
  answers the same 401 `INVALID_CREDENTIALS` (no lock oracle) and an `auth.account.locked` audit event is written. Per-IP rate limits return 429
  with `Retry-After`.

Send `Authorization: Bearer <accessToken>` on every other call. Access tokens live 15 minutes.

## Refresh and logout

* `POST /auth/refresh` `{refreshToken}` → new access **and** refresh token; the old refresh token is spent.
  Re-using a spent refresh token revokes the whole session and returns 401 `INVALID_REFRESH_TOKEN`.
* `POST /auth/logout` revokes the current session. `GET /auth/sessions` lists sessions;
  `DELETE /auth/sessions/{id}` revokes one. Password change and reset revoke all other sessions.

## Native clients (mobile app)

The mobile app (ADR-0023) uses this bearer flow directly, not the web BFF. It keeps the refresh token in the platform
keystore (Keychain / Android Keystore, device-only, excluded from backups) and the access token in memory; refreshes
are single-flight because reusing a spent refresh token revokes the session. After sign-in it may register the
device for push notifications:

* `PUT /me/push-devices` `{token, platform: IOS|ANDROID}` — an Expo push token, bound to the calling session. A
  device stops receiving notifications when that session is revoked or expires; at most 10 devices per person.
* `POST /me/push-devices/unregister` `{token}` — idempotent; call it before logout.

Notification texts are fixed and generic; the payload carries only `organizationId`, `expenseId` and `kind`.

## MFA (TOTP, RFC 6238)

* `POST /auth/mfa/totp/enroll` → secret + `otpauth://` URI (secret encrypted at rest with AES-256-GCM).
* `POST /auth/mfa/totp/activate` `{code}` → enables MFA and returns 10 recovery codes **once** (stored hashed).
* `POST /auth/mfa/recovery-codes` regenerates them; `POST /auth/mfa/totp/disable` requires the password and a valid code.
* A TOTP code cannot be used twice (last used time step stored per factor).

## Password reset

`POST /auth/password/reset` `{email}` → 202 always; email with a 30-minute single-use token.
`POST /auth/password/reset/confirm` `{token, newPassword}` → 200, all sessions revoked.

## Authorization

Tenant resources: `/organizations/{orgId}/…`. Non-member → 404; member without permission → 403 `FORBIDDEN`.

| Role | Rank | Permissions (summary) |
|---|---|---|
| OWNER | 100 | all; only Owners grant or manage Owner |
| ADMINISTRATOR | 90 | all permissions (cannot grant Owner) |
| FINANCE_MANAGER | 70 | sources, imports, annotate, export, categories, reconciliation incl. approve and reverse, reports and report export, suppliers, expenses incl. approval and payment recording, budgets |
| ACCOUNTANT | 50 | imports, annotate, export, reconciliation matching (no approval), reports and report export, suppliers, create expenses, record payments, read budgets |
| OPERATOR | 30 | imports, annotate, read reconciliation, read suppliers, create expenses |
| AUDITOR | 20 | read-only incl. members, export, reports and report export, suppliers, expenses, budgets and **audit log** |
| VIEWER | 10 | read organization, sources, transactions, reconciliation, reports (no download), suppliers, expenses, budgets |

The authoritative mapping is `com.fincore.authorization.Role`.

`GET /organizations/{id}` (and the organization list) returns `myPermissions`: the caller's effective permissions in
that organization, computed by the backend from the membership role. Clients use it to show or hide controls; it
grants nothing, and every call is still authorized server-side.

## API keys (machine clients)

`Authorization: Bearer fck_…`. A key works in one organization only, with its scopes intersected with its creator's
current role, never for administration or four-eyes approvals, and never on personal endpoints
(`USER_SESSION_REQUIRED`). Only Owner and Administrator (`API_KEY_MANAGE`, `WEBHOOK_MANAGE`) manage keys and
webhooks, with a user session. Details and webhook signature verification: [webhooks.md](webhooks.md), ADR-0013.
