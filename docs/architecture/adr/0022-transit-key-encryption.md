# ADR-0022 Key-encryption keys in OpenBao/Vault Transit

**Context.** ADR-0021 put the key-encryption keys (KEKs) behind a port but implemented only the local provider: the
KEKs are read from the environment and live in process memory. Anyone who can read the process environment or memory
can unwrap every data key. A managed KMS is tied to a cloud provider that is not chosen yet (REMEDIATION_PLAN.md item 2).

**Decision.**
- `TransitKeyEncryptionProvider` implements the port against the Transit engine of **OpenBao** (open source, MPL-2.0)
  or **HashiCorp Vault**, which share the API. It is selected with `CRYPTO_PROVIDER=transit`; `local` stays the default.
  The KEK never leaves the Transit server: the application sends a data key and gets back a ciphertext.
- The Transit key must be `aes256-gcm96`, **derived**, **not exportable**, without plaintext backup. The provider checks
  this at startup and refuses to start otherwise. Each wrap uses the derivation context `koraya-dek:<dekId>`, the same
  binding as the local provider: a wrapped data key cannot be swapped for another.
- KEK id `transit:<key>:v<version>` (latest version at startup, pinned on every wrap). A rotation in Transit is picked
  up at the next start, and the existing re-wrap step moves every data key to the new version (audited). Only after
  that may `min_decryption_version` be raised; a data key wrapped by a retired version stops the start.
- Local KEKs still configured remain readable: switching to Transit with `CRYPTO_KEY_K1` still set migrates every
  data key at the first start, after which the local keys are removed.
- HTTPS only (plain HTTP only with an explicit test flag), no redirects, 5 s timeout. The token is read from a file
  (`CRYPTO_TRANSIT_TOKEN_FILE`) on every call, so an agent (OpenBao/Vault Agent, Kubernetes auth) can renew it without a
  restart. Least-privilege policy: `update` on `transit/encrypt/koraya` and `transit/decrypt/koraya`, `read` on
  `transit/keys/koraya`; nothing else.
- Fail closed: Transit unreachable at startup → the application does not start. Data keys are cached in memory after
  unwrap, so Transit is called at startup and at rotation only, not per request.

**Evidence.** `TransitKeyEncryptionIT` runs against a real OpenBao 2.4.1 server (image pinned by digest): it checks the
startup refusals (non-derived key, exportable key, plain HTTP, unknown key, bad token), the binding (a wrap does not open
under another data key id), token-file renewal, the migration from local keys, a Transit rotation followed by
`min_decryption_version=2`, and the selection of exactly one provider by configuration.

**Not done.** No OpenBao/Vault cluster is operated: running one (high availability, unseal with a cloud KMS or Shamir
keys, backups, audit device) is a platform decision tied to the hosting (item 2). Until then production must not claim
KMS protection. The data keys are still in application memory while the process runs: Transit protects them at rest
and against environment leaks, not against a compromised running process.

**Consequences.** Compromise of the database and of the application environment no longer reveals the data keys
without also using the Transit server, where each use is authenticated and can be audited and revoked. Cost: one more
critical dependency at startup.
