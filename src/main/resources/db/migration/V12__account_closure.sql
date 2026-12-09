-- Account closure (ADR-0019): a closed account keeps its id (referenced by accounting records and the audit trail)
-- but no longer carries personal data.
ALTER TABLE app_user DROP CONSTRAINT app_user_status_check;
ALTER TABLE app_user ADD CONSTRAINT app_user_status_check
    CHECK (status IN ('PENDING_VERIFICATION', 'ACTIVE', 'DISABLED', 'CLOSED'));
ALTER TABLE app_user ADD COLUMN closed_at TIMESTAMPTZ;
ALTER TABLE app_user ADD CONSTRAINT app_user_closed_consistency CHECK ((status = 'CLOSED') = (closed_at IS NOT NULL));

CREATE INDEX transaction_comment_author_idx ON transaction_comment (author_id, created_at DESC);
CREATE INDEX api_key_creator_idx ON api_key (created_by) WHERE revoked_at IS NULL;
