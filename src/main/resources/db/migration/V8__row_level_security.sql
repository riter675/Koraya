-- Row-level security as defence in depth (ADR-0014).
--
-- Every organization-scoped request runs, once AccessGuard has checked the membership, under the
-- non-owner role fincore_app with app.org_id set for the transaction only (SET LOCAL). Policies then
-- hide and refuse rows of any other organization, so a query that forgets its organization_id filter
-- cannot leak or modify another tenant's data. Work outside a tenant context (authentication, outbox
-- workers, creating an organization) keeps running as the owner role, which RLS does not restrict.

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'fincore_app') THEN
        CREATE ROLE fincore_app NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
    END IF;
END
$$;
-- The migration (and application) login role must be able to SET ROLE fincore_app.
GRANT fincore_app TO CURRENT_USER;

GRANT USAGE ON SCHEMA public TO fincore_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO fincore_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO fincore_app;
-- Future tables created by later migrations get the same rights.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO fincore_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO fincore_app;
-- The migration history is not application data.
REVOKE ALL ON TABLE flyway_schema_history FROM fincore_app;

-- Current tenant, or NULL outside a tenant context. Accessing a tenant table as fincore_app without a
-- tenant set therefore returns nothing (fail closed).
CREATE FUNCTION app_current_org() RETURNS uuid
    LANGUAGE sql STABLE PARALLEL SAFE
AS $$ SELECT nullif(current_setting('app.org_id', true), '')::uuid $$;

DO $$
DECLARE
    t text;
BEGIN
    FOREACH t IN ARRAY ARRAY[
        'organization_member', 'organization_invitation', 'financial_source', 'financial_account', 'import_job', 'import_error',
        'transaction_category', 'financial_transaction', 'transaction_comment', 'transaction_change',
        'reconciliation_run', 'reconciliation_match', 'reconciliation_exception', 'supplier', 'expense', 'budget',
        'api_key', 'webhook_endpoint', 'webhook_delivery']
    LOOP
        EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
        EXECUTE format('CREATE POLICY tenant_isolation ON %I TO fincore_app USING (organization_id = app_current_org()) '
                       'WITH CHECK (organization_id = app_current_org())', t);
    END LOOP;
END
$$;

ALTER TABLE organization ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON organization TO fincore_app USING (id = app_current_org()) WITH CHECK (id = app_current_org());

-- Original import files carry no organization column: visible only through a visible import job
-- (the sub-select is itself filtered by import_job's policy).
ALTER TABLE import_file ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON import_file TO fincore_app
    USING (EXISTS (SELECT 1 FROM import_job j WHERE j.id = import_job_id))
    WITH CHECK (EXISTS (SELECT 1 FROM import_job j WHERE j.id = import_job_id));

-- Audit: a tenant sees only its own events; system events without organization may still be written.
ALTER TABLE audit_event ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_read ON audit_event FOR SELECT TO fincore_app USING (organization_id = app_current_org());
CREATE POLICY tenant_write ON audit_event FOR INSERT TO fincore_app
    WITH CHECK (organization_id IS NULL OR organization_id = app_current_org());

-- outbox_event and idempotency_record are infrastructure tables keyed by event/principal: not under RLS
-- (outbox rows are written in tenant transactions but only read by workers running as the owner).
