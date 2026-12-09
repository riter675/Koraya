# Threat model and security controls (STRIDE)

Scope: the API, its PostgreSQL database and the SMTP relay. Out of scope today: the reverse proxy/TLS, the frontend,
infrastructure hardening (no production environment exists).

## Assets
Financial statements and transactions of client organizations; user credentials and MFA secrets; the audit trail;
membership/roles (they gate everything else).

## Controls in place (implemented and tested)

| Threat | Control | Evidence |
|---|---|---|
| **S**poofing — credential stuffing | Argon2id behind a bounded hashing gate (503 `AUTH_BUSY` under bursts); per-account escalating lockout in DB; per-IP limiter; uniform 401 for unknown/locked | `AuthenticationIT` lockout, rate-limit tests |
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

1. **Tenant-less work runs as `fincore_system`** (ADR-0020): authentication, workers and webhook delivery are not
   bound to one tenant by RLS; `fincore_system` has explicit `system_access` policies (all rows) but no DDL, no
   ownership and no UPDATE/DELETE on the audit table. Isolation for that code relies on its own queries
   (TenantIsolationIT covers its outcomes). `idempotency_record` is keyed per principal, not per tenant.
2. **Rate limiting** is shared through PostgreSQL (ADR-0015) with fixed windows: up to 2× the limit can pass across
   a window boundary.
3. **Malware scanning is opt-in** (ADR-0016). Without `CLAMAV_ENABLED`, files are recorded `NOT_CONFIGURED`. The
   adapter is tested against a fake clamd and against the real engine (`./gradlew engineTest`). XLSX is still parsed by Apache POI in-process.
4. **No breached-password check** (HIBP k-anonymity); common-password list is short.
5. **Key management** (ADR-0021): envelope encryption with online rotation and re-encryption is in place, but the
   key-encryption keys come from the environment unless `CRYPTO_PROVIDER=transit` (ADR-0022, tested against OpenBao):
   **no KMS, HSM or Transit server is operated yet**. Running data keys stay in process memory either way.
6. **Dependency scanning** (Trivy, pinned) runs in CI on both lockfiles and the runtime image and fails on fixable
   HIGH/CRITICAL. Unfixed findings are not reported by the gate (`--ignore-unfixed`). All images are pinned
   by digest; their updates are manual (no dependency bot).
7. No penetration test and no TLS configuration (expected at the edge). HTTP load tests exist
   (`docs/operations/LOAD_TESTING.md`), measured on a workstation only.
8. Email delivery depends on SMTP without DKIM/SPF configuration (infrastructure concern).
9. **Webhook SSRF**: the connection is pinned to the checked address (no DNS rebinding window) and limited to port
   443. Residual: a public address that the attacker controls is allowed by design; egress should still leave
   through a fixed address so customers can allow-list it (PRODUCTION_ARCHITECTURE.md).
10. **API keys** are checked against the database on every request (immediate revocation) and rate limited per key
    by the shared limiter. No sandbox organization or test-mode keys.
