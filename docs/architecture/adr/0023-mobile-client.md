# ADR-0023 Mobile client: receipts and push notifications

**Context.** People who approve or record expenses are often away from a desk. They need a phone app for the
everyday tasks: sign in (with MFA), pick an organization, look at the month's flows and transactions, enter an expense
with a photo of its receipt, and approve or reject the expenses waiting for them. The web client goes through the
KORAYA BFF (HttpOnly cookies, CSRF, CSP); a native app has no browser cookie jar and no same-origin policy to rely on.

**Decision.**
- **Client.** `mobile/` is an Expo (React Native) app for Android and iOS, written in TypeScript with Expo Router. It
  calls the public API directly with the bearer flow already documented in `docs/api/authentication.md`; the BFF and
  its browser protections are unchanged. Scope is limited on purpose ("essentiel terrain"); administration, security
  settings, imports, reconciliation, reports and payment recording stay on the web.
- **Tokens on the device.** The refresh token is the only long-lived secret. It is stored with `expo-secure-store`
  (Keychain / Android Keystore, `WHEN_UNLOCKED_THIS_DEVICE_ONLY`: never in backups, never moved to another device).
  The access token (15 min) is kept in memory only. Because the backend revokes the whole session when a spent refresh
  token is reused, refreshes are single-flight and the new refresh token is persisted before the new access token is
  used. A 401 on an API call triggers one refresh and one replay; a 401 on refresh signs the person out.
- **Biometric unlock** is optional and off by default. When on, a restored session stays locked until Face ID /
  fingerprint succeeds, and the app locks again after some time in the background. It is a local gate only: the
  server-side session rules (lifetime, revocation, MFA at sign-in) are unchanged. Sign-out revokes the session on the
  server, even from the locked state.
- **Receipts** (`/organizations/{orgId}/expenses/{expenseId}/receipts`). JPEG, PNG or PDF, detected from the file's
  magic bytes (the client's declared type is ignored), at most 10 MB and 5 per expense, the same file once per expense
  (SHA-256). Only the author may add or remove them, and only while the expense is a draft; anyone who may read the
  expense may read them. Files go through the ClamAV scan of ADR-0016 (fail closed: 503 when enabled and unreachable);
  without a scanner the row records `scan_status = NOT_CONFIGURED`. Content is encrypted with the data keys of
  ADR-0021, bound to the row id, with the key id in its own column so key rotation re-encrypts receipts by index.
  Receipts are accounting evidence: they are kept with their expense and have no retention purge. The app downsizes
  photos to 2000 px and strips EXIF (location) before upload.
- **Push notifications** through Expo's push service, **off by default** (`PUSH_ENABLED=false`). A device is
  registered by the person behind a session (`PUT /me/push-devices`), tied to that session, and forgotten when the
  session is revoked or expires (cascade + retention rule), when Expo answers `DeviceNotRegistered`, or beyond 10
  devices per person. Texts are **fixed and generic** ("Une dépense attend votre décision."): they travel through
  Expo, Google FCM and Apple APNs, so they carry no amount, name or description. The payload holds only the
  organization and expense ids; the app loads the details through the API after the person opens it. Sends go
  through the transactional outbox, so a failed delivery never rolls back the business action. Submitted → approvers
  other than the author (four-eyes); approved / rejected → the author.
- New audit events: `expense.receipt.added`, `expense.receipt.removed`, `push.device.registered`,
  `push.device.unregistered`. Personal data export lists push devices by platform and date (never the token).

**Evidence.** `MobileSupportIT` (receipt upload, type detection, limits, duplicate, rights, draft-only changes,
encrypted storage, re-encryption after key rotation, push recipients and generic texts, registration bound to the
session, `DeviceNotRegistered` cleanup), `ExpoPushSenderTest` (Expo response parsing, token format),
`AuditCoverageIT` and `TenantIsolationIT` (new endpoints and tables). Mobile unit tests: session refresh single-flight, 401 handling, API
client retry, input parsing and money formatting. Manual end-to-end run on an Android emulator against the local
stack: sign-in, organization choice, dashboard, transactions, draft with camera receipts, submission, approval with
budget overrun by a second account.

**Not done.** iOS was not run (needs a Mac or EAS Build). Push was not delivered end to end: Expo Go on Android has no remote push
since SDK 53, so it needs a development build with an EAS project id and FCM / APNs credentials (the backend side,
outbox to Expo API, is covered by tests with a recording sender).
No certificate pinning: the app relies on the platform's TLS validation. No offline queue: entering an expense needs
the network. Malware scanning of receipts is only as good as the ClamAV deployment of ADR-0016.

**Consequences.** A second client speaks to the API directly, so the API's own controls (bearer tokens, permissions,
RLS, rate limits, idempotency keys) carry the whole security load for it; nothing in the web's BFF protections was
relaxed. Operators who enable push accept Expo, FCM and APNs as processors of device tokens and of the generic texts.
