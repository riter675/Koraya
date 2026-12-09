# ADR-0010 Transactional outbox and database idempotency

**Outbox.** Side effects (emails, import processing, future webhooks) are written to `outbox_event` in the business
transaction (`OutboxPublisher` requires an active transaction). A poller claims due events with
`FOR UPDATE SKIP LOCKED` and a lease, calls the handler, and on failure reschedules with exponential backoff and full
jitter; after 8 attempts the event is `DEAD` and visible for operators. Handlers must be idempotent (delivery is
at-least-once). Email payloads containing tokens are scrubbed once delivered.

**Idempotency.** Mutating endpoints that create money-relevant objects accept `Idempotency-Key`. The key is reserved
(`INSERT … ON CONFLICT DO NOTHING`) in its own short transaction; the stored response is written in the *same*
transaction as the operation, so a crash cannot leave "done but not recorded". Same key + same request → stored
response replayed; same key + different request → 422 `IDEMPOTENCY_KEY_REUSED`; same key still running → 409
`IDEMPOTENCY_REQUEST_IN_PROGRESS`. Keys are scoped per principal and operation.

**Consequences.** No message broker is needed. Throughput of the outbox is bounded by polling (1 s) and batch size,
adequate for emails and imports; webhooks at volume may need a dedicated worker pool.
