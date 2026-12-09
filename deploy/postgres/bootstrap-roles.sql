-- KORAYA database roles (ADR-0020). Run as a cluster administrator BEFORE the application starts, and again after
-- any password change: the script is idempotent.
--
--   psql -v ON_ERROR_STOP=1 -v runtime_user=fincore_runtime -v runtime_password="$DB_RUNTIME_PASSWORD" \
--        -v migration_user=fincore -f deploy/postgres/bootstrap-roles.sql
--
-- Roles:
--   migration_user   owns the schema; used by Flyway only (never by the running application).
--   fincore_app      NOLOGIN. Tenant role: the application switches to it with SET LOCAL ROLE once AccessGuard has
--                    checked the membership; row-level security limits it to app.org_id.
--   fincore_system   NOLOGIN. Work outside one tenant (authentication, workers, organization creation). Data rights
--                    only, through explicit policies; no DDL, no TRUNCATE, no audit rewrite, no migration history.
--   runtime_user     LOGIN, owns nothing, member of fincore_app and fincore_system. The connection pool uses it.
--
-- The password travels as a session setting and is cleared at the end; keep log_statement below 'all' while
-- running this script, or the password reaches the server log.
SELECT set_config('koraya.runtime_user', :'runtime_user', false),
       set_config('koraya.runtime_password', :'runtime_password', false),
       set_config('koraya.migration_user', :'migration_user', false);

DO $$
DECLARE
    runtime_user   text := current_setting('koraya.runtime_user');
    runtime_pw     text := current_setting('koraya.runtime_password');
    migration_user text := current_setting('koraya.migration_user');
    attrs          text := 'LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION INHERIT';
BEGIN
    IF runtime_user IS NULL OR runtime_user = '' OR runtime_pw IS NULL OR length(runtime_pw) < 16 THEN
        RAISE EXCEPTION 'runtime_user and a runtime_password of at least 16 characters are required';
    END IF;
    IF runtime_user = migration_user THEN
        RAISE EXCEPTION 'the runtime user must differ from the migration (owner) user';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'fincore_app') THEN
        CREATE ROLE fincore_app NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'fincore_system') THEN
        CREATE ROLE fincore_system NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
    END IF;

    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = runtime_user) THEN
        EXECUTE format('ALTER ROLE %I %s PASSWORD %L', runtime_user, attrs, runtime_pw);
    ELSE
        EXECUTE format('CREATE ROLE %I %s PASSWORD %L', runtime_user, attrs, runtime_pw);
    END IF;
    EXECUTE format('GRANT fincore_app, fincore_system TO %I', runtime_user);
    EXECUTE format('GRANT CONNECT ON DATABASE %I TO %I', current_database(), runtime_user);
    -- A runaway query or a forgotten transaction must not hold locks for ever.
    EXECUTE format('ALTER ROLE %I SET statement_timeout = %L', runtime_user, '60s');
    EXECUTE format('ALTER ROLE %I SET idle_in_transaction_session_timeout = %L', runtime_user, '120s');

    -- The schema owner grants the tenant role to itself in V8 (it needs ADMIN on it when it is not a superuser).
    IF migration_user <> '' AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = migration_user) THEN
        EXECUTE format('GRANT fincore_app, fincore_system TO %I WITH ADMIN OPTION', migration_user);
    END IF;
END
$$;

RESET koraya.runtime_password;
RESET koraya.runtime_user;
RESET koraya.migration_user;
