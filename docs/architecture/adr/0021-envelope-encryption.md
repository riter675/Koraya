# ADR-0021 Envelope encryption with row-bound field values and online key rotation

**Context.** TOTP seeds and webhook signing secrets were encrypted with AES-256-GCM using keys read directly from
environment variables. There was no key-encryption layer, no way to retire a key without leaving old values unreadable
(no re-encryption), no inventory of which key protected how many values, and no associated data: a ciphertext copied
from one row into another still decrypted.

**Decision.**
- Two tiers. **Key-encryption keys** (KEKs) come from configuration (`CRYPTO_KEY_<ID>`, injected by the platform's
  secret manager) behind the `KeyEncryptionProvider` port. **Data keys** (DEKs, 256-bit, random) are stored in
  `data_encryption_key` only wrapped by a KEK; wrapping binds the DEK id as associated data.
- Field format 2: `[0xFE][idLength][dekId][iv][ciphertext+tag]` with associated data `<table>.<column>:<row id>`.
  Format-1 values (KEK used directly, no context) stay readable and are rewritten by the re-encryption job.
- At startup (advisory lock across instances): every DEK wrapped by a non-active KEK is re-wrapped with the active one;
  a new DEK is created when none is active or the active one is older than `data-key-max-age` (365 days), the previous
  one becoming `RETIRED`. Startup fails if a DEK is wrapped by an unconfigured KEK.
- `KeyRotationService` (hourly, and on demand in tests) re-encrypts values not under the active DEK, row by row with
  a compare-and-set update, then marks `DESTROYED` (wrapped material erased) every retired DEK that no value
  references. Metric `fincore.crypto.encrypted_values{key}`.
- Key events (`crypto.data_key.created|retired|rewrapped|destroyed`) are written to the audit trail as system events.
- `data_encryption_key` is global (no tenant data) and not readable by the tenant role.

**Not done.** (Update: a Transit adapter now exists, ADR-0022; no managed KMS or HSM is operated.) With the local
provider, the KEKs are in process memory, read from the environment. A KMS adapter (AWS KMS, Google Cloud KMS, Azure Key Vault, Vault/OpenBao Transit) only has to implement
`wrap`/`unwrap`; it is called at startup and on rotation, not per field. Until one is configured, the protection of
the KEKs is that of the environment that injects them.

**Consequences.** A database dump alone does not reveal secrets, KEK rotation costs one re-wrap per data key, data key
rotation and retirement are online, and moving a ciphertext between rows is detected.
