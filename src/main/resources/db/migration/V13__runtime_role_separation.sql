-- Least-privilege runtime (ADR-0020). Until now the application connected as the schema owner, which bypasses
-- row-level security outside tenant requests and could alter tables, disable the audit trigger or rewrite the
-- migration history. From this version the pool connects as a separate login (see deploy/postgres/bootstrap-roles.sql)
-- that owns nothing and acts through two roles:
--   fincore_app     tenant work, limited by the tenant_isolation policies of V8;
--   fincore_system  work outside one tenant, limited to data rights through the explicit system_access policies below.

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'fincore_system') THEN
        CREATE ROLE fincore_system NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
    END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO fincore_system;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO fincore_system;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO fincore_system;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO fincore_system;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO fincore_system;
REVOKE ALL ON TABLE flyway_schema_history FROM fincore_system;

-- The audit trail is append-only by trigger (V1). Remove the rights as well, so the barrier does not rest on the
-- trigger alone: neither runtime role may update or delete audit events. The operator purge goes through the
-- SECURITY DEFINER function audit_purge_before (V11), which runtime roles cannot execute.
REVOKE UPDATE, DELETE ON TABLE audit_event FROM fincore_app, fincore_system;

-- The outbox carries tenant event payloads. Tenant transactions only append to it; reading, claiming and finishing
-- events is the workers' job (system role). Before this version the tenant role could read every tenant's events.
ALTER TABLE outbox_event ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_write ON outbox_event FOR INSERT TO fincore_app
    WITH CHECK (organization_id IS NULL OR organization_id = app_current_org());
REVOKE SELECT, UPDATE, DELETE ON TABLE outbox_event FROM fincore_app;

-- Explicit system access on every table that has row-level security. Without these policies RLS would deny the
-- system role everything (default deny for non-owners). Tenant transactions never run as fincore_system: they switch
-- to fincore_app, which is not a member of fincore_system.
DO $$
DECLARE
    t text;
BEGIN
    FOR t IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
             WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relrowsecurity AND c.relname <> 'audit_event'
    LOOP
        EXECUTE format('CREATE POLICY system_access ON %I TO fincore_system USING (true) WITH CHECK (true)', t);
    END LOOP;
END
$$;
CREATE POLICY system_read ON audit_event FOR SELECT TO fincore_system USING (true);
CREATE POLICY system_write ON audit_event FOR INSERT TO fincore_system WITH CHECK (true);
