# ADR-0013 API keys bound to a person and an organization; signed webhooks through the outbox

**Context.** Customers' ERPs and scripts need machine access, and need to be told when imports finish or expenses
are decided. Classic failures: an omnipotent or immortal key, a leaked key that re-creates itself, keys that keep
working after their creator leaves, webhooks used as an SSRF proxy towards internal services or cloud metadata,
unsigned or replayable callbacks, and lost events.

**Decision — API keys.**
* A key belongs to **one organization** and acts **on behalf of its creator**: effective rights = key scopes ∩ the
  creator's *current* role. Demoting the creator shrinks the key; removing them, suspending the organization or the
  account disables it (checked on every request, no cache). Calls made with a key on another organization get 404.
* Secret `fck_` + 256 random bits, shown once; only its SHA-256 is stored (high-entropy secret, no slow hash needed).
  Mandatory expiry (1–365 days, default 90), immediate revocation, at most 25 active keys per organization.
* Scopes are permission names. Some permissions are **never** grantable to a key (`machineAllowed = false`):
  organization update, member, API-key and webhook management (a leaked key cannot entrench itself) and the
  four-eyes decisions (expense approval, reconciliation approval and reversal), which stay human.
* Endpoints about the person (profile, sessions, MFA, creating organizations, accepting invitations) refuse keys
  with 403 `USER_SESSION_REQUIRED`.
* Per-key rate limit (configurable per key, default 600/min) enforced in the security filter, 429 + `Retry-After`.
  Same in-memory limiter as ADR-0005, with the same multi-instance limitation.
* Audit: actions are attributed to the creator (`actor_user_id`) and tagged `viaApiKeyId`; idempotency keys are
  namespaced per API key.

**Decision — webhooks.**
* Endpoints per organization (max 10), subscribed to a closed catalogue of event types. Managed by Owner and
  Administrator with a user session only.
* Business modules call `IntegrationEvents.publish` (shared interface) **inside their transaction**: the developer
  module writes one `webhook_delivery` row per subscribed active endpoint plus one outbox event. No event without a
  committed change, no committed change without its event.
* Body = JSON envelope (`id`, `type`, `apiVersion`, `createdAt`, `organizationId`, `data`) stored once, so every retry
  sends identical bytes. `data` carries identifiers, statuses and amounts, never free text or personal data.
* Signature `Fincore-Signature: t=<unix>,v1=<hex HMAC-SHA256(secret, "<t>.<body>")>`; secret `whsec_…` returned once,
  stored AES-256-GCM-encrypted (it must be usable to sign), rotatable (no overlap window: the old secret stops at once).
* Delivery at-least-once via the outbox: exponential backoff with full jitter, 8 attempts, then `DEAD`; manual
  redelivery of `DEAD` deliveries; delivery log with status code and a short error (no response body stored).
  An endpoint with 50 consecutive failed attempts is disabled and the fact audited.
* **SSRF**: https only, no credentials or fragment; every address the host resolves to must be public (loopback,
  RFC 1918, link-local incl. 169.254.169.254, CGNAT, multicast, documentation, NAT64, 6to4, ULA and reserved ranges
  refused). Checked at registration **and** before each attempt; a refused target is not retried. Redirects are never
  followed; 5 s connect and 10 s request timeouts. `allowLoopbackHttp` exists for development and tests only.

**Consequences / residual risk.**
* Between the SSRF check and the connection the JDK client resolves the name again: a DNS-rebinding attacker with a
  very short TTL could still slip through. Production should route webhook egress through a proxy that enforces the
  same deny list (defence in depth); pinning the checked address is not possible with the JDK client over TLS.
* Every key-authenticated request costs one indexed query (plus at most one `last_used_at` write per minute).
* No sandbox organization and no "test mode" keys yet; no overlapping secrets during rotation.
