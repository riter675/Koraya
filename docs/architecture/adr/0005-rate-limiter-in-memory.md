# ADR-0005 In-memory rate limiter (temporary)

**Status.** Accepted for single-instance deployment; to be superseded in Phase 10.

**Context.** Login, registration, reset and MFA endpoints need throttling. A distributed limiter needs Redis or a DB
table with high write rates.

**Decision.** A per-IP token-bucket limiter held in memory (`shared.security.RateLimiter`) protects the
unauthenticated endpoints. The *durable* brute-force control is per-account: failed logins are counted in
`app_user`, and after 5 failures the account is locked for an escalating period (15 min doubling up to 24 h). MFA
challenges allow 5 attempts.

**Consequences.** With several instances behind a load balancer, the per-IP limit is multiplied by the instance count
and resets on restart. The account lockout still holds because it is in PostgreSQL. Phase 10 replaces the limiter
with a shared store and adds per-API-key limits.
