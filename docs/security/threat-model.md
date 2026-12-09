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
| **R**epudiation | Audit events with actor, org, object, IP, user agent, request id; sensitive fields sanitized; every state-changing endpoint declared and checked against the audit rows of the whole suite | `AuditSanitizer` unit tests, `AuditCoverageIT` |
| **T**ampering — audit retention | Audit rows deletable only through `audit_purge_before()` (not executable by the runtime role, cutoff ≥ 1 year, self-audited) | `RetentionIT` |
| **I**nformation disclosure — other tenants | `AccessGuard` (404 for non-members), `organization_id` in every query | cross-tenant tests in every IT class |
| Information disclosure — errors | RFC 9457 with generic detail; stack traces only in logs | `FoundationTest` |
| Information disclosure — DB leak | Token hashes only; TOTP seeds AES-256-GCM with key id (rotation-ready); emails' tokens scrubbed from outbox after delivery | `OutboxAndIdempotencyIT` scrub test |
| CSV formula injection in exports | Cells starting with `= + - @ \t \r` are prefixed with `'` | `TransactionIT` |
| **D**enial of service — uploads | 10 MB limit, 100 000 rows max, streaming XLSX reader, processing off the request thread | `ImportIT` size/row tests |
| Information disclosure — operational metrics | `/actuator/prometheus` and `/metrics` restricted to allowed CIDRs by socket address; other actuator endpoints denied | `FoundationTest` metrics test |
| DoS — expensive queries | Page size ≤ 200, period caps, export row cap, per-user `api` limit (600/min) | ITs, `RateLimitIT`, `docs/operations/performance.md` |
| **E**levation of privilege | Role ranks; only Owner grants Owner; no self role change; last-owner rule under row lock | `OrganizationIT` incl. concurrency test |
| Elevation — approval bypass | Four-eyes on manual matches with amount difference | `ReconciliationIT` |

Also: stateless API (no cookies → CSRF disabled), `X-Content-Type-Options`, `X-Frame-Options: DENY`,
`Referrer-Policy`, HSTS (effective behind TLS), container runs as non-root, `.env` git-ignored, Gradle wrapper
checksum pinned. CI secret scanning (gitleaks) is configured but has never run (no remote yet).

## Known gaps (not done — do not assume protection)

1. **RLS does not cover tenant-less work** (ADR-0014): authentication, organization creation, outbox and import
   workers, webhook delivery and independent audit writes run as the owner role; `outbox_event` and
   `idempotency_record` have no policy. The local stack also connects as a superuser (see runbook).
2. **Rate limiting** is shared through PostgreSQL (ADR-0015) with fixed windows: up to 2× the limit can pass across
   a window boundary.
3. **Malware scanning is opt-in** (ADR-0016). Without `CLAMAV_ENABLED`, files are recorded `NOT_CONFIGURED`. The
   adapter is tested against a fake clamd only. XLSX is still parsed by Apache POI in-process.
4. **No breached-password check** (HIBP k-anonymity); common-password list is short.
5. **Key management**: the AES key comes from an environment variable; no KMS/HSM, no automated rotation job
   (the format supports rotation via key id).
6. **Dependency scanning** (Trivy) ran locally on 2026-12-09: 0 fixable HIGH/CRITICAL in the jar dependencies and the
   runtime image after fixes; one MEDIUM (OpenTelemetry tracestate CVE) fixed by a version override. The CI job has
   not run yet (no remote). Unfixed findings are not reported by the gate (`--ignore-unfixed`).
7. No penetration test, no HTTP load test (in-process measurements only, `docs/operations/performance.md`), no TLS
   configuration (expected at the proxy).
8. Email delivery depends on SMTP without DKIM/SPF configuration (infrastructure concern).
9. **Webhook SSRF residual risk**: addresses are checked at registration and before each attempt, but the JDK client
   resolves the host again when connecting (DNS rebinding window). Route webhook egress through a proxy enforcing the
   same deny list in production (ADR-0013).
10. **API keys** are checked against the database on every request (immediate revocation) and rate limited per key
    by the shared limiter. No sandbox organization or test-mode keys.
