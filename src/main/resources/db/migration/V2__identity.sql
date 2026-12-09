-- Identity & access: users, sessions, rotating refresh tokens, MFA, one-time tokens.

CREATE TABLE app_user (
    id                     UUID PRIMARY KEY,
    email                  VARCHAR(254) NOT NULL,
    email_normalized       VARCHAR(254) NOT NULL UNIQUE,
    password_hash          VARCHAR(255) NOT NULL,
    first_name             VARCHAR(100) NOT NULL,
    last_name              VARCHAR(100) NOT NULL,
    phone                  VARCHAR(20),
    status                 VARCHAR(20)  NOT NULL DEFAULT 'PENDING_VERIFICATION'
                               CHECK (status IN ('PENDING_VERIFICATION', 'ACTIVE', 'DISABLED')),
    email_verified_at      TIMESTAMPTZ,
    failed_login_count     INT          NOT NULL DEFAULT 0 CHECK (failed_login_count >= 0),
    locked_until           TIMESTAMPTZ,
    password_changed_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
    created_at             TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at             TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CHECK (email_normalized = lower(email_normalized))
);

CREATE TABLE user_session (
    id             UUID PRIMARY KEY,
    user_id        UUID        NOT NULL REFERENCES app_user (id),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_seen_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at     TIMESTAMPTZ NOT NULL,
    ip_address     VARCHAR(64),
    user_agent     VARCHAR(256),
    mfa_verified   BOOLEAN     NOT NULL DEFAULT false,
    revoked_at     TIMESTAMPTZ,
    revoke_reason  VARCHAR(40),
    CHECK (expires_at > created_at)
);
CREATE INDEX user_session_user_idx ON user_session (user_id) WHERE revoked_at IS NULL;

-- Only SHA-256 digests of tokens are stored.
CREATE TABLE access_token (
    token_hash  BYTEA PRIMARY KEY,
    session_id  UUID        NOT NULL REFERENCES user_session (id),
    expires_at  TIMESTAMPTZ NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    revoked_at  TIMESTAMPTZ
);
CREATE INDEX access_token_session_idx ON access_token (session_id);

CREATE TABLE refresh_token (
    token_hash   BYTEA PRIMARY KEY,
    session_id   UUID        NOT NULL REFERENCES user_session (id),
    expires_at   TIMESTAMPTZ NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    used_at      TIMESTAMPTZ
);
CREATE INDEX refresh_token_session_idx ON refresh_token (session_id);

CREATE TABLE mfa_totp_factor (
    user_id          UUID PRIMARY KEY REFERENCES app_user (id),
    secret_encrypted BYTEA       NOT NULL,
    status           VARCHAR(20) NOT NULL CHECK (status IN ('PENDING', 'ACTIVE')),
    last_used_step   BIGINT      NOT NULL DEFAULT 0,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    activated_at     TIMESTAMPTZ
);

CREATE TABLE mfa_recovery_code (
    id         UUID PRIMARY KEY,
    user_id    UUID        NOT NULL REFERENCES app_user (id),
    code_hash  BYTEA       NOT NULL,
    used_at    TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, code_hash)
);

-- Short-lived challenge between password check and second factor.
CREATE TABLE mfa_challenge (
    token_hash  BYTEA PRIMARY KEY,
    user_id     UUID        NOT NULL REFERENCES app_user (id),
    expires_at  TIMESTAMPTZ NOT NULL,
    attempts    INT         NOT NULL DEFAULT 0,
    consumed_at TIMESTAMPTZ,
    ip_address  VARCHAR(64),
    user_agent  VARCHAR(256)
);

CREATE TABLE one_time_token (
    token_hash  BYTEA PRIMARY KEY,
    user_id     UUID        NOT NULL REFERENCES app_user (id),
    purpose     VARCHAR(30) NOT NULL CHECK (purpose IN ('EMAIL_VERIFICATION', 'PASSWORD_RESET')),
    expires_at  TIMESTAMPTZ NOT NULL,
    consumed_at TIMESTAMPTZ,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX one_time_token_user_idx ON one_time_token (user_id, purpose);
