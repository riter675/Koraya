# ADR-0003 Opaque, database-validated tokens

**Context.** The spec requires immediate revocation (logout, password change, member removal, refresh-token reuse).
Stateless JWTs cannot be revoked before expiry without a deny-list, which reintroduces a DB lookup anyway.

**Decision.** Access tokens (`fca_…`, 15 min) and refresh tokens (`fcr_…`, single use, session lifetime 30 days) are
256-bit random values. Only their SHA-256 hash is stored. Every request looks up the access token hash joined to an
active session and an active user. Refresh rotates both tokens; presenting an already-used refresh token revokes the
whole session (`REFRESH_TOKEN_REUSE` audit event).

**Consequences.** One indexed lookup per request (primary-key on the hash). Revocation is immediate. Tokens are
meaningless if the DB leaks because only hashes are stored (high-entropy input, so a fast hash is adequate; Argon2 is
reserved for passwords).
