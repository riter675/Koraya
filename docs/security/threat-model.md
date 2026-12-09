# Threat model and security controls (STRIDE)

Scope: the API, its PostgreSQL database and the SMTP relay. Out of scope today: the reverse proxy/TLS, the frontend,
infrastructure hardening (no production environment exists).

## Assets
Financial statements and transactions of client organizations; user credentials and MFA secrets; the audit trail;
membership/roles (they gate everything else).

## Controls in place (implemented and tested)

| Threat | Control | Evidence |
|---|---|---|
| **S**poofing — credential stuffing | Argon2id; per-account escalating lockout in DB; per-IP limiter; uniform 401 for unknown/locked | `AuthenticationIT` lockout, rate-limit tests |
| Spoofing — stolen access token | 15-min opaque tokens validated against DB; logout/password change revoke immediately | `AuthenticationIT` logout/revocation tests |
| Spoofing — stolen refresh token | Single-use rotation; reuse revokes the session | `AuthenticationIT` reuse test, concurrent refresh test |
| Spoofing — phished password | TOTP MFA, replay-protected; recovery codes hashed, single use | RFC 6238 vectors in `UnitTests`, MFA ITs |
| Account enumeration | register / reset / resend always 202; login same 401; members via invitation | `AuthenticationIT` enumeration tests |
| **T**ampering — audit log | `audit_event` UPDATE/DELETE/TRUNCATE blocked by trigger | `FoundationTest` |
| Tampering — imported facts | Trigger forbids changing date/amount/currency/description/ref; annotations versioned in `transaction_change` | `TransactionIT` |
| Tampering — cross-tenant references | Composite FKs `(organization_id, id)` | schema V4/V5 |
| **R**epudiation | Audit events with actor, org, object, IP, user agent, request id; sensitive fields sanitized | `AuditSanitizer` unit tests, audit ITs |
| **I**nformation disclosure — other tenants | `AccessGuard` (404 for non-members), `organization_id` in every query | cross-tenant tests in every IT class |
| Information disclosure — errors | RFC 9457 with generic detail; stack traces only in logs | `FoundationTest` |
| Information disclosure — DB leak | Token hashes only; TOTP seeds AES-256-GCM with key id (rotation-ready); emails' tokens scrubbed from outbox after delivery | `OutboxAndIdempotencyIT` scrub test |
| CSV formula injection in exports | Cells starting with `= + - @ \t \r` are prefixed with `'` | `TransactionIT` |
| **D**enial of service — uploads | 10 MB limit, 100 000 rows max, streaming XLSX reader, processing off the request thread | `ImportIT` size/row tests |
| Information disclosure — operational metrics | `/actuator/prometheus` and `/metrics` restricted to allowed CIDRs by socket address; other actuator endpoints denied | `FoundationTest` metrics test |
| DoS — expensive queries | Page size ≤ 200, period caps, export row cap | ITs |
| **E**levation of privilege | Role ranks; only Owner grants Owner; no self role change; last-owner rule under row lock | `OrganizationIT` incl. concurrency test |
| Elevation — approval bypass | Four-eyes on manual matches with amount difference | `ReconciliationIT` |

Also: stateless API (no cookies → CSRF disabled), `X-Content-Type-Options`, `X-Frame-Options: DENY`,
`Referrer-Policy`, HSTS (effective behind TLS), container runs as non-root, `.env` git-ignored, Gradle wrapper
checksum pinned. CI secret scanning (gitleaks) is configured but has never run (no remote yet).

## Known gaps (not done — do not assume protection)

1. **No PostgreSQL RLS.** A missing `organization_id` filter in a future query would leak data; only code review and
   tests catch it today.
2. **Rate limiter is per instance and in memory** (ADR-0005).
3. **No malware scanning** of uploads (`NOT_SCANNED`). XLSX is parsed by Apache POI in-process.
4. **No breached-password check** (HIBP k-anonymity); common-password list is short.
5. **Key management**: the AES key comes from an environment variable; no KMS/HSM, no automated rotation job
   (the format supports rotation via key id).
6. **No dependency vulnerability scan has been run** locally; CI has gitleaks only. Add OWASP dependency-check or
   Trivy before production.
7. No penetration test, no load test, no TLS configuration (expected at the proxy).
8. Email delivery depends on SMTP without DKIM/SPF configuration (infrastructure concern).
9. **Webhook SSRF residual risk**: addresses are checked at registration and before each attempt, but the JDK client
   resolves the host again when connecting (DNS rebinding window). Route webhook egress through a proxy enforcing the
   same deny list in production (ADR-0013).
10. **API keys** are checked against the database on every request (immediate revocation) and rate limited per key
    by the in-memory limiter (same multi-instance caveat as item 2). No sandbox organization or test-mode keys.
