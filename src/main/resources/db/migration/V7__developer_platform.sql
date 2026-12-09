-- Developer platform: organization-bound API keys and signed webhooks (ADR-0013).

-- An API key acts on behalf of its creator inside ONE organization, limited to its scopes AND to the
-- creator's current role. Only the SHA-256 digest of the secret is stored.
CREATE TABLE api_key (
    id                    UUID PRIMARY KEY,
    organization_id       UUID         NOT NULL REFERENCES organization (id),
    name                  VARCHAR(100) NOT NULL,
    token_prefix          VARCHAR(16)  NOT NULL,
    token_hash            BYTEA        NOT NULL UNIQUE,
    scopes                TEXT[]       NOT NULL CHECK (cardinality(scopes) BETWEEN 1 AND 60),
    rate_limit_per_minute INT          NOT NULL CHECK (rate_limit_per_minute BETWEEN 1 AND 6000),
    created_by            UUID         NOT NULL REFERENCES app_user (id),
    created_at            TIMESTAMPTZ  NOT NULL DEFAULT now(),
    expires_at            TIMESTAMPTZ  NOT NULL,
    last_used_at          TIMESTAMPTZ,
    revoked_at            TIMESTAMPTZ,
    revoked_by            UUID REFERENCES app_user (id),
    UNIQUE (organization_id, id),
    CHECK (expires_at > created_at),
    CHECK ((revoked_at IS NULL) = (revoked_by IS NULL))
);
CREATE INDEX api_key_org_idx ON api_key (organization_id, created_at DESC);

CREATE TABLE webhook_endpoint (
    id                   UUID PRIMARY KEY,
    organization_id      UUID          NOT NULL REFERENCES organization (id),
    url                  VARCHAR(2048) NOT NULL,
    description          VARCHAR(200),
    event_types          TEXT[]        NOT NULL CHECK (cardinality(event_types) >= 1),
    -- Needed in clear to sign payloads: encrypted with the application key (AES-256-GCM), never returned after creation.
    secret_encrypted     BYTEA         NOT NULL,
    status               VARCHAR(20)   NOT NULL CHECK (status IN ('ACTIVE', 'DISABLED', 'DELETED')),
    disabled_reason      VARCHAR(200),
    consecutive_failures INT           NOT NULL DEFAULT 0,
    created_by           UUID          NOT NULL REFERENCES app_user (id),
    created_at           TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at           TIMESTAMPTZ   NOT NULL DEFAULT now(),
    version              BIGINT        NOT NULL DEFAULT 0,
    UNIQUE (organization_id, id)
);
CREATE INDEX webhook_endpoint_org_idx ON webhook_endpoint (organization_id, status);

-- One row per (endpoint, event). The body is stored once so every retry sends identical bytes.
CREATE TABLE webhook_delivery (
    id               UUID PRIMARY KEY,
    organization_id  UUID         NOT NULL,
    endpoint_id      UUID         NOT NULL,
    event_id         UUID         NOT NULL,
    event_type       VARCHAR(60)  NOT NULL,
    body             TEXT         NOT NULL,
    status           VARCHAR(20)  NOT NULL CHECK (status IN ('PENDING', 'FAILED', 'SUCCEEDED', 'DEAD')),
    attempts         INT          NOT NULL DEFAULT 0,
    last_status_code INT,
    last_error       VARCHAR(500),
    created_at       TIMESTAMPTZ  NOT NULL DEFAULT now(),
    last_attempt_at  TIMESTAMPTZ,
    delivered_at     TIMESTAMPTZ,
    UNIQUE (endpoint_id, event_id),
    FOREIGN KEY (organization_id, endpoint_id) REFERENCES webhook_endpoint (organization_id, id),
    CHECK ((status = 'SUCCEEDED') = (delivered_at IS NOT NULL))
);
CREATE INDEX webhook_delivery_endpoint_idx ON webhook_delivery (endpoint_id, created_at DESC);
