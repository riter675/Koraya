# ADR-0018 Audit coverage proven by the test suite; retention by a daily purge job

**Context.** Phase 7 requires that every state-changing operation be audited and that personal and operational data
not be kept longer than needed. Audit calls are written by hand in each service, so a new endpoint can silently miss
one. Nothing was deleted so far: sessions (IP, user agent), expired token hashes, finished outbox events, webhook
delivery bodies and raw import files accumulated forever.

**Decision — audit coverage.** `AuditCoverageIT` declares, for each of the 56 state-changing endpoints, the audit
actions it must emit (`ALWAYS`, or `WHEN_EFFECTIVE` for the two anti-enumeration endpoints that accept requests
which change nothing). A test-only MVC interceptor records every state-changing request of the *whole* integration
suite with the audit actions committed under its correlation id (read from that test context's own database).
The class runs last (`ClassOrderer`) and fails when: an exposed endpoint has no declaration (or the reverse), a
successful non-replayed call left none of its declared actions, or a declared endpoint was never called
successfully. The check found two real gaps, now fixed: TOTP enrollment (`auth.mfa.enrollment_started`) and
verification-email resend (`auth.email.verification_resent`).

**Decision — retention.** `RetentionService` runs daily (`fincore.retention.cron`, UTC) as the schema owner, in
batches of `batch-size` rows, one short transaction per batch, with `FOR UPDATE SKIP LOCKED` so concurrent instances
do not block each other (they only duplicate effort). Each run writes `retention.purge.completed` with per-rule
counts and increments `fincore.retention.purged{rule}`.

| Data | Deleted after | Reason |
|---|---|---|
| Sessions (with their tokens) | 90 days after expiry or revocation | IP / user agent are personal data; useful for incident review for a quarter |
| Expired access/refresh tokens, MFA challenges, one-time tokens | 7 days after expiry | hashes with no further use |
| Idempotency records, rate-limit windows | at expiry | technical |
| Outbox events | DONE: 30 days; DEAD: 180 days; PENDING/PROCESSING never | DEAD kept for investigation |
| Webhook deliveries | SUCCEEDED/DEAD: 90 days; PENDING/FAILED never | body copies business data |
| Raw file + raw error rows of REJECTED/FAILED imports | 90 days | nothing booked depends on them; the job row stays |
| Raw file of completed imports | **kept** (`completed-import-files` unset) | accounting evidence; period to be set by counsel |
| Audit events | **never by the job** | see below |

Audit history is deleted only through `audit_purge_before(cutoff, max_rows)`, a `SECURITY DEFINER` function not
executable by the runtime role. It refuses cutoffs younger than one year, deletes in bounded batches, disables the
append-only trigger only inside its own transaction and records `audit.purged`.

**Consequences.** Adding an endpoint now requires a decision about its audit. The coverage proof depends on the
functional tests driving each endpoint to success; endpoints no test reached are exercised by journeys inside
`AuditCoverageIT`. Retry of a failed import whose file was purged returns 409 `IMPORT_FILE_PURGED`. All periods are
engineering proposals: legal periods (OHADA accounting records, Loi 2019-014) are not decided. Not covered: account
closure, erasure/anonymisation of a user, data export for data subjects.
