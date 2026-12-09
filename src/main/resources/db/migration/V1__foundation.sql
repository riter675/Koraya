-- Foundation: transactional outbox, idempotency records, append-only audit trail.

CREATE TABLE outbox_event (
    id              BIGSERIAL PRIMARY KEY,
    event_id        UUID        NOT NULL UNIQUE,
    event_type      VARCHAR(100) NOT NULL,
    aggregate_type  VARCHAR(100) NOT NULL,
    aggregate_id    VARCHAR(100) NOT NULL,
    organization_id UUID,
    payload         JSONB       NOT NULL,
    status          VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PROCESSING', 'DONE', 'DEAD')),
    attempts        INT         NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    available_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    locked_until    TIMESTAMPTZ,
    last_error      VARCHAR(500),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    processed_at    TIMESTAMPTZ
);
CREATE INDEX outbox_event_pending_idx ON outbox_event (available_at, id) WHERE status = 'PENDING';
CREATE INDEX outbox_event_processing_idx ON outbox_event (locked_until) WHERE status = 'PROCESSING';

CREATE TABLE idempotency_record (
    scope               VARCHAR(100) NOT NULL,
    principal_id        UUID         NOT NULL,
    idempotency_key     VARCHAR(128) NOT NULL,
    request_fingerprint CHAR(64)     NOT NULL,
    status              VARCHAR(20)  NOT NULL CHECK (status IN ('IN_PROGRESS', 'COMPLETED')),
    response_status     INT,
    response_body       TEXT,
    created_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
    expires_at          TIMESTAMPTZ  NOT NULL,
    PRIMARY KEY (scope, principal_id, idempotency_key),
    CHECK (status <> 'COMPLETED' OR (response_status IS NOT NULL AND response_body IS NOT NULL))
);
CREATE INDEX idempotency_record_expiry_idx ON idempotency_record (expires_at);

CREATE TABLE audit_event (
    id              UUID PRIMARY KEY,
    occurred_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),
    actor_user_id   UUID,
    organization_id UUID,
    action          VARCHAR(100) NOT NULL,
    object_type     VARCHAR(60),
    object_id       VARCHAR(100),
    outcome         VARCHAR(20)  NOT NULL CHECK (outcome IN ('SUCCESS', 'FAILURE', 'DENIED')),
    request_id      VARCHAR(64),
    ip_address      VARCHAR(64),
    metadata        JSONB        NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX audit_event_org_time_idx ON audit_event (organization_id, occurred_at DESC);
CREATE INDEX audit_event_actor_time_idx ON audit_event (actor_user_id, occurred_at DESC);
CREATE INDEX audit_event_object_idx ON audit_event (organization_id, object_type, object_id);

-- Append-only: the application can never rewrite history. Retention purges must be done by a
-- dedicated, separately-privileged maintenance role that disables this trigger explicitly.
CREATE FUNCTION audit_event_immutable() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'audit_event is append-only (% rejected)', TG_OP USING ERRCODE = 'insufficient_privilege';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER audit_event_no_update BEFORE UPDATE OR DELETE ON audit_event
    FOR EACH ROW EXECUTE FUNCTION audit_event_immutable();
CREATE TRIGGER audit_event_no_truncate BEFORE TRUNCATE ON audit_event
    FOR EACH STATEMENT EXECUTE FUNCTION audit_event_immutable();
