-- Mobile client support (ADR-0023): receipts attached to expenses, and the devices that receive push notifications.

-- Receipts are accounting evidence: kept with their expense (no retention purge), encrypted at rest with the data keys
-- of ADR-0021. key_id names the data key that protects content_encrypted, so key rotation can find stale rows without
-- reading every blob.
CREATE TABLE expense_receipt (
    id                UUID PRIMARY KEY,
    organization_id   UUID         NOT NULL,
    expense_id        UUID         NOT NULL,
    uploaded_by       UUID         NOT NULL REFERENCES app_user (id),
    file_name         VARCHAR(200) NOT NULL,
    content_type      VARCHAR(40)  NOT NULL CHECK (content_type IN ('image/jpeg', 'image/png', 'application/pdf')),
    file_size         BIGINT       NOT NULL CHECK (file_size > 0),
    file_sha256       CHAR(64)     NOT NULL,
    scan_status       VARCHAR(20)  NOT NULL CHECK (scan_status IN ('CLEAN', 'NOT_CONFIGURED')),
    key_id            VARCHAR(60)  NOT NULL,
    content_encrypted BYTEA        NOT NULL,
    created_at        TIMESTAMPTZ  NOT NULL DEFAULT now(),
    FOREIGN KEY (organization_id, expense_id) REFERENCES expense (organization_id, id),
    UNIQUE (expense_id, file_sha256)
);
CREATE INDEX expense_receipt_expense_idx ON expense_receipt (organization_id, expense_id, created_at);
CREATE INDEX expense_receipt_key_idx ON expense_receipt (key_id);

ALTER TABLE expense_receipt ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON expense_receipt TO fincore_app
    USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
CREATE POLICY system_access ON expense_receipt TO fincore_system USING (true) WITH CHECK (true);

-- Push devices belong to a person and to the session that registered them: a device stops receiving notifications
-- when its session is revoked or expires, and disappears with the session (retention purge, account closure).
-- The token is an Expo push token (opaque routing identifier, no message content).
CREATE TABLE push_device (
    id                 UUID PRIMARY KEY,
    user_id            UUID         NOT NULL REFERENCES app_user (id),
    session_id         UUID         NOT NULL REFERENCES user_session (id) ON DELETE CASCADE,
    token              VARCHAR(200) NOT NULL UNIQUE,
    platform           VARCHAR(10)  NOT NULL CHECK (platform IN ('IOS', 'ANDROID')),
    created_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
    last_registered_at TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX push_device_user_idx ON push_device (user_id);
CREATE INDEX push_device_session_idx ON push_device (session_id);
