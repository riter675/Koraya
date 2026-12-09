-- Data retention (ADR-0018): indexes that keep the daily purge from scanning whole tables, and the only sanctioned
-- way to delete audit history.

CREATE INDEX user_session_expiry_idx ON user_session (expires_at);
CREATE INDEX access_token_expiry_idx ON access_token (expires_at);
CREATE INDEX refresh_token_expiry_idx ON refresh_token (expires_at);
CREATE INDEX mfa_challenge_expiry_idx ON mfa_challenge (expires_at);
CREATE INDEX one_time_token_expiry_idx ON one_time_token (expires_at);
CREATE INDEX outbox_event_finished_idx ON outbox_event (status, coalesce(processed_at, created_at)) WHERE status IN ('DONE', 'DEAD');
CREATE INDEX webhook_delivery_finished_idx ON webhook_delivery (created_at) WHERE status IN ('SUCCEEDED', 'DEAD');
CREATE INDEX import_job_finished_idx ON import_job (status, coalesce(completed_at, created_at));

-- Audit history stays append-only for the application. Deleting old events is an operator decision, taken through
-- this function only:
--   * it refuses any cutoff less than one year old (technical safety net; the legal period is set by policy, see
--     docs/compliance/data-protection.md);
--   * it deletes at most max_rows events per call, so the table lock below stays short (call it in a loop);
--   * it records its own run as an audit event, which therefore can never be erased by the same call.
-- The trigger is disabled and re-enabled inside the caller's transaction: other sessions never observe it disabled
-- (they wait on the SHARE ROW EXCLUSIVE lock instead). EXECUTE is revoked from PUBLIC; grant it to a dedicated
-- maintenance role, never to the runtime role.
CREATE FUNCTION audit_purge_before(cutoff TIMESTAMPTZ, max_rows INT DEFAULT 10000) RETURNS BIGINT
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
    purged BIGINT;
BEGIN
    IF cutoff IS NULL OR cutoff > now() - INTERVAL '1 year' THEN
        RAISE EXCEPTION 'audit retention cutoff must be at least one year in the past (got %)', cutoff
            USING ERRCODE = 'invalid_parameter_value';
    END IF;
    IF max_rows IS NULL OR max_rows < 1 OR max_rows > 100000 THEN
        RAISE EXCEPTION 'max_rows must be between 1 and 100000' USING ERRCODE = 'invalid_parameter_value';
    END IF;

    ALTER TABLE audit_event DISABLE TRIGGER audit_event_no_update;
    DELETE FROM audit_event WHERE id IN (
        SELECT id FROM audit_event WHERE occurred_at < cutoff ORDER BY occurred_at LIMIT max_rows);
    GET DIAGNOSTICS purged = ROW_COUNT;
    ALTER TABLE audit_event ENABLE TRIGGER audit_event_no_update;

    INSERT INTO audit_event (id, action, object_type, outcome, metadata)
    VALUES (gen_random_uuid(), 'audit.purged', 'audit_event', 'SUCCESS',
            jsonb_build_object('cutoff', cutoff, 'purged', purged, 'executedBy', session_user));
    RETURN purged;
END;
$$;

REVOKE ALL ON FUNCTION audit_purge_before(TIMESTAMPTZ, INT) FROM PUBLIC;
