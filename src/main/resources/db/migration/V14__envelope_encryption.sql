-- Envelope encryption (ADR-0021). Field values are encrypted with data encryption keys (DEKs); each DEK is stored here
-- only wrapped (encrypted) by a key-encryption key (KEK) that never reaches the database: an environment-supplied key
-- today, a KMS / HSM key through the same KeyEncryptionProvider port later.
CREATE TABLE data_encryption_key (
    id           VARCHAR(40)  PRIMARY KEY,
    kek_id       VARCHAR(100),
    wrapped_key  BYTEA,
    status       VARCHAR(20)  NOT NULL CHECK (status IN ('ACTIVE', 'RETIRED', 'DESTROYED')),
    created_at   TIMESTAMPTZ  NOT NULL DEFAULT now(),
    retired_at   TIMESTAMPTZ,
    destroyed_at TIMESTAMPTZ,
    CHECK ((status = 'DESTROYED') = (wrapped_key IS NULL)),
    CHECK (status = 'DESTROYED' OR kek_id IS NOT NULL)
);
-- At most one active data key at a time.
CREATE UNIQUE INDEX data_encryption_key_one_active ON data_encryption_key ((true)) WHERE status = 'ACTIVE';

-- Key material is for the system role only (key service at startup, re-encryption job); tenants never read it.
REVOKE ALL ON TABLE data_encryption_key FROM fincore_app;
