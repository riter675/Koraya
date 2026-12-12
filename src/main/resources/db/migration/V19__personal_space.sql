-- KORAYA Personnel foundations (ADR-0024 personal space, ADR-0025 declared facts).
-- Additive only: every existing row keeps its meaning (kind BUSINESS, origin IMPORT), every existing guarantee holds.
-- Guard functions are SECURITY DEFINER so their checks read the rows they need regardless of the caller's tenant
-- context; they only ever refuse, never write.

-- ---------------------------------------------------------------- space kind

ALTER TABLE organization ADD COLUMN kind VARCHAR(10) NOT NULL DEFAULT 'BUSINESS' CHECK (kind IN ('BUSINESS', 'PERSONAL'));
-- One personal space per person.
CREATE UNIQUE INDEX organization_one_personal_space_uq ON organization (created_by) WHERE kind = 'PERSONAL';

CREATE FUNCTION organization_kind_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.kind IS DISTINCT FROM OLD.kind THEN
        RAISE EXCEPTION 'the kind of a space never changes' USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER organization_kind_immutable BEFORE UPDATE ON organization FOR EACH ROW EXECUTE FUNCTION organization_kind_guard();

CREATE FUNCTION is_personal_space(org uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$ SELECT EXISTS (SELECT 1 FROM organization WHERE id = org AND kind = 'PERSONAL') $$;
-- Callable by the runtime roles (the invoker-rights guards use it), not by anyone else.
REVOKE ALL ON FUNCTION is_personal_space(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION is_personal_space(uuid) TO fincore_app, fincore_system;

-- True only for the schema owner, the role migrations and SECURITY DEFINER functions run as. Neither runtime role
-- (fincore_app, fincore_system) can pass it, even by setting the purge marker themselves.
CREATE FUNCTION acting_as_schema_owner() RETURNS boolean
    LANGUAGE sql STABLE SET search_path = public, pg_temp
AS $$ SELECT current_user = (SELECT tableowner FROM pg_tables WHERE schemaname = 'public' AND tablename = 'financial_transaction') $$;

-- A personal space has exactly one member: its creator, as OWNER. Holds against any code path, including direct SQL.
CREATE FUNCTION personal_space_member_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
    creator uuid;
BEGIN
    SELECT created_by INTO creator FROM organization WHERE id = NEW.organization_id AND kind = 'PERSONAL';
    IF FOUND AND (NEW.user_id IS DISTINCT FROM creator OR NEW.role <> 'OWNER') THEN
        RAISE EXCEPTION 'a personal space belongs to its owner only' USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER organization_member_personal_guard BEFORE INSERT OR UPDATE ON organization_member
    FOR EACH ROW EXECUTE FUNCTION personal_space_member_guard();

-- Business-only features cannot exist inside a personal space.
CREATE FUNCTION business_only_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
BEGIN
    IF is_personal_space(NEW.organization_id) THEN
        RAISE EXCEPTION '% is not available in a personal space', TG_TABLE_NAME USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
END;
$$;
DO $$
DECLARE
    t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['organization_invitation', 'api_key', 'webhook_endpoint', 'supplier', 'expense', 'budget',
                           'reconciliation_run', 'reconciliation_match', 'reconciliation_exception']
    LOOP
        EXECUTE format('CREATE TRIGGER %I BEFORE INSERT ON %I FOR EACH ROW EXECUTE FUNCTION business_only_guard()', t || '_business_only', t);
    END LOOP;
END
$$;

-- ---------------------------------------------------------------- sources and accounts

ALTER TABLE financial_source DROP CONSTRAINT financial_source_type_check;
ALTER TABLE financial_source ADD CONSTRAINT financial_source_type_check
    CHECK (type IN ('BANK', 'MOBILE_MONEY', 'PAYMENT_PROVIDER', 'INTERNAL_BOOKS', 'CASH', 'OTHER'));

-- Lets transactions and declarations reference (account, currency) together: a row can only carry its account's currency.
CREATE UNIQUE INDEX financial_account_currency_uq ON financial_account (organization_id, id, currency);

-- ---------------------------------------------------------------- transactions: origin, exclusion, correction

ALTER TABLE financial_transaction
    ADD COLUMN origin VARCHAR(10) NOT NULL DEFAULT 'IMPORT' CHECK (origin IN ('IMPORT', 'MANUAL')),
    ADD COLUMN recorded_by UUID REFERENCES app_user (id),
    ADD COLUMN excluded_at TIMESTAMPTZ,
    ADD COLUMN exclusion_reason VARCHAR(500),
    ADD COLUMN corrects_transaction_id UUID,
    ALTER COLUMN import_job_id DROP NOT NULL,
    ALTER COLUMN source_row_number DROP NOT NULL;

ALTER TABLE financial_transaction
    -- An imported row always comes from a file line; a manual row never does and always names who declared it.
    ADD CONSTRAINT financial_transaction_origin_shape CHECK (
        (origin = 'IMPORT' AND import_job_id IS NOT NULL AND source_row_number IS NOT NULL AND recorded_by IS NULL)
        OR (origin = 'MANUAL' AND import_job_id IS NULL AND source_row_number IS NULL AND recorded_by IS NOT NULL)),
    ADD CONSTRAINT financial_transaction_exclusion_reason CHECK ((excluded_at IS NULL) = (exclusion_reason IS NULL)),
    -- Only a declared row corrects another one, and never itself.
    ADD CONSTRAINT financial_transaction_correction_shape CHECK (
        corrects_transaction_id IS NULL OR (origin = 'MANUAL' AND corrects_transaction_id <> id)),
    ADD CONSTRAINT financial_transaction_corrects_fk FOREIGN KEY (organization_id, corrects_transaction_id)
        REFERENCES financial_transaction (organization_id, id);
-- At most one active correction per transaction.
CREATE UNIQUE INDEX financial_transaction_one_correction_uq ON financial_transaction (corrects_transaction_id)
    WHERE corrects_transaction_id IS NOT NULL AND excluded_at IS NULL;
-- Checked for new and changed rows; existing imported rows already carry their account's currency (import rule).
ALTER TABLE financial_transaction ADD CONSTRAINT financial_transaction_account_currency_fk
    FOREIGN KEY (organization_id, account_id, currency) REFERENCES financial_account (organization_id, id, currency) NOT VALID;
CREATE INDEX financial_transaction_org_active_date_idx ON financial_transaction (organization_id, booking_date DESC, id) WHERE excluded_at IS NULL;

-- Origin-aware immutability (replaces the V4 guard, same trigger).
--   IMPORT: every fact frozen, as before; annotations and exclusion may change.
--   MANUAL: date, value date, amount, description, type and reference may change (the service records each change);
--           what the row IS (space, account, currency, origin, author, first declaration) never changes.
--   No row is ever deleted, except by the personal-space purge run at account closure (purge_personal_space).
CREATE OR REPLACE FUNCTION financial_transaction_guard() RETURNS trigger AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF current_setting('koraya.purging_space', true) = OLD.organization_id::text AND acting_as_schema_owner() THEN
            RETURN OLD;
        END IF;
        -- Same message as V4 for imported rows.
        RAISE EXCEPTION '% transactions cannot be deleted', CASE OLD.origin WHEN 'IMPORT' THEN 'imported' ELSE 'declared' END
            USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NEW.organization_id IS DISTINCT FROM OLD.organization_id OR NEW.account_id IS DISTINCT FROM OLD.account_id
       OR NEW.currency IS DISTINCT FROM OLD.currency OR NEW.origin IS DISTINCT FROM OLD.origin
       OR NEW.import_job_id IS DISTINCT FROM OLD.import_job_id OR NEW.source_row_number IS DISTINCT FROM OLD.source_row_number
       OR NEW.dedup_fingerprint IS DISTINCT FROM OLD.dedup_fingerprint OR NEW.original_data IS DISTINCT FROM OLD.original_data
       OR NEW.recorded_by IS DISTINCT FROM OLD.recorded_by OR NEW.corrects_transaction_id IS DISTINCT FROM OLD.corrects_transaction_id THEN
        RAISE EXCEPTION '%', CASE OLD.origin WHEN 'IMPORT' THEN 'imported transaction facts are immutable' ELSE 'transaction identity is immutable' END
            USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF OLD.origin = 'IMPORT' AND (
          NEW.external_ref IS DISTINCT FROM OLD.external_ref OR NEW.booking_date IS DISTINCT FROM OLD.booking_date
          OR NEW.value_date IS DISTINCT FROM OLD.value_date OR NEW.amount_minor IS DISTINCT FROM OLD.amount_minor
          OR NEW.description IS DISTINCT FROM OLD.description OR NEW.transaction_type IS DISTINCT FROM OLD.transaction_type) THEN
        RAISE EXCEPTION 'imported transaction facts are immutable' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NEW.excluded_at IS DISTINCT FROM OLD.excluded_at AND NOT is_personal_space(NEW.organization_id) THEN
        RAISE EXCEPTION 'exclusion exists in personal spaces only' USING ERRCODE = 'insufficient_privilege';
    END IF;
    -- A transfer leg keeps its direction and cannot be excluded while linked: unlink the transfer first.
    IF (NEW.excluded_at IS NOT NULL OR sign(NEW.amount_minor) <> sign(OLD.amount_minor))
       AND EXISTS (SELECT 1 FROM transfer WHERE outgoing_transaction_id = OLD.id OR incoming_transaction_id = OLD.id) THEN
        RAISE EXCEPTION 'a transfer leg cannot be excluded or change direction' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Declared rows exist in personal spaces only (ADR-0025).
CREATE FUNCTION financial_transaction_insert_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.origin = 'MANUAL' AND NOT is_personal_space(NEW.organization_id) THEN
        RAISE EXCEPTION 'manual transactions exist in personal spaces only' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NEW.excluded_at IS NOT NULL THEN
        RAISE EXCEPTION 'a transaction is created included' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER financial_transaction_insert_rules BEFORE INSERT ON financial_transaction
    FOR EACH ROW EXECUTE FUNCTION financial_transaction_insert_guard();

-- ---------------------------------------------------------------- transfers

CREATE TABLE transfer (
    id                      UUID PRIMARY KEY,
    organization_id         UUID        NOT NULL REFERENCES organization (id),
    outgoing_transaction_id UUID        NOT NULL,
    incoming_transaction_id UUID        NOT NULL,
    created_by              UUID        NOT NULL REFERENCES app_user (id),
    created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (organization_id, id),
    CHECK (outgoing_transaction_id <> incoming_transaction_id),
    FOREIGN KEY (organization_id, outgoing_transaction_id) REFERENCES financial_transaction (organization_id, id),
    FOREIGN KEY (organization_id, incoming_transaction_id) REFERENCES financial_transaction (organization_id, id)
);
-- A transaction is a leg of at most one transfer, on either side.
CREATE UNIQUE INDEX transfer_outgoing_uq ON transfer (outgoing_transaction_id);
CREATE UNIQUE INDEX transfer_incoming_uq ON transfer (incoming_transaction_id);
CREATE INDEX transfer_org_idx ON transfer (organization_id, created_at DESC);

-- Shape of a transfer: personal space, money leaves one account and arrives on another, neither leg excluded nor
-- already used on the other side. Legs may be in different currencies: each keeps its own (no invented rate).
CREATE FUNCTION transfer_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
    o financial_transaction%ROWTYPE;
    i financial_transaction%ROWTYPE;
BEGIN
    IF NOT is_personal_space(NEW.organization_id) THEN
        RAISE EXCEPTION 'transfers exist in personal spaces only' USING ERRCODE = 'insufficient_privilege';
    END IF;
    SELECT * INTO o FROM financial_transaction WHERE id = NEW.outgoing_transaction_id FOR SHARE;
    SELECT * INTO i FROM financial_transaction WHERE id = NEW.incoming_transaction_id FOR SHARE;
    IF o.amount_minor >= 0 OR i.amount_minor <= 0 THEN
        RAISE EXCEPTION 'a transfer goes from a debit to a credit' USING ERRCODE = 'check_violation';
    END IF;
    IF o.account_id = i.account_id THEN
        RAISE EXCEPTION 'a transfer links two different accounts' USING ERRCODE = 'check_violation';
    END IF;
    IF o.excluded_at IS NOT NULL OR i.excluded_at IS NOT NULL THEN
        RAISE EXCEPTION 'an excluded transaction cannot be part of a transfer' USING ERRCODE = 'check_violation';
    END IF;
    IF EXISTS (SELECT 1 FROM transfer t WHERE t.id <> NEW.id AND (t.incoming_transaction_id = NEW.outgoing_transaction_id
                                                                 OR t.outgoing_transaction_id = NEW.incoming_transaction_id)) THEN
        RAISE EXCEPTION 'a transaction is a leg of one transfer at most' USING ERRCODE = 'unique_violation';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER transfer_shape BEFORE INSERT OR UPDATE ON transfer FOR EACH ROW EXECUTE FUNCTION transfer_guard();

-- ---------------------------------------------------------------- declared balances

-- "This account held balance_minor at the end of as_of_date", stated by the owner. Append-only: a wrong declaration
-- is withdrawn (kept, flagged), never edited or deleted.
CREATE TABLE balance_declaration (
    id              UUID PRIMARY KEY,
    organization_id UUID         NOT NULL,
    account_id      UUID         NOT NULL,
    balance_minor   BIGINT       NOT NULL,
    currency        CHAR(3)      NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
    as_of_date      DATE         NOT NULL,
    note            VARCHAR(200),
    declared_by     UUID         NOT NULL REFERENCES app_user (id),
    declared_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),
    withdrawn_at    TIMESTAMPTZ,
    withdrawn_by    UUID REFERENCES app_user (id),
    UNIQUE (organization_id, id),
    FOREIGN KEY (organization_id, account_id, currency) REFERENCES financial_account (organization_id, id, currency),
    CHECK ((withdrawn_at IS NULL) = (withdrawn_by IS NULL))
);
CREATE INDEX balance_declaration_active_idx ON balance_declaration (account_id, as_of_date DESC, declared_at DESC) WHERE withdrawn_at IS NULL;

CREATE FUNCTION balance_declaration_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NOT is_personal_space(NEW.organization_id) THEN
            RAISE EXCEPTION 'balance declarations exist in personal spaces only' USING ERRCODE = 'insufficient_privilege';
        END IF;
        RETURN NEW;
    END IF;
    IF TG_OP = 'DELETE' THEN
        IF current_setting('koraya.purging_space', true) = OLD.organization_id::text AND acting_as_schema_owner() THEN
            RETURN OLD;
        END IF;
        RAISE EXCEPTION 'balance declarations are append-only' USING ERRCODE = 'insufficient_privilege';
    END IF;
    -- UPDATE: only withdrawing, once.
    IF OLD.withdrawn_at IS NOT NULL OR NEW.withdrawn_at IS NULL
       OR (NEW.id, NEW.organization_id, NEW.account_id, NEW.balance_minor, NEW.currency, NEW.as_of_date, NEW.note, NEW.declared_by, NEW.declared_at)
          IS DISTINCT FROM (OLD.id, OLD.organization_id, OLD.account_id, OLD.balance_minor, OLD.currency, OLD.as_of_date, OLD.note, OLD.declared_by, OLD.declared_at) THEN
        RAISE EXCEPTION 'a balance declaration can only be withdrawn, once' USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER balance_declaration_append_only BEFORE INSERT OR UPDATE OR DELETE ON balance_declaration
    FOR EACH ROW EXECUTE FUNCTION balance_declaration_guard();

-- ---------------------------------------------------------------- row-level security for the new tables

DO $$
DECLARE
    t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['transfer', 'balance_declaration']
    LOOP
        EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
        EXECUTE format('CREATE POLICY tenant_isolation ON %I TO fincore_app USING (organization_id = app_current_org()) '
                       'WITH CHECK (organization_id = app_current_org())', t);
        EXECUTE format('CREATE POLICY system_access ON %I TO fincore_system USING (true) WITH CHECK (true)', t);
    END LOOP;
END
$$;

-- ---------------------------------------------------------------- erasure at account closure

-- Deletes everything a personal space holds, then the space itself. Runs as the schema owner (SECURITY DEFINER), the
-- only role the immutability triggers let delete, and only while the purge marker names this space. Executable by
-- the system role, which runs account closure; never by the tenant role. Refuses anything that is not a personal
-- space. Audit events are kept (append-only; the closure anonymises the actor).
CREATE FUNCTION purge_personal_space(space uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
BEGIN
    IF NOT is_personal_space(space) THEN
        RAISE EXCEPTION 'only a personal space can be purged' USING ERRCODE = 'insufficient_privilege';
    END IF;
    PERFORM set_config('koraya.purging_space', space::text, true);
    DELETE FROM transfer WHERE organization_id = space;
    DELETE FROM balance_declaration WHERE organization_id = space;
    DELETE FROM transaction_comment WHERE organization_id = space;
    DELETE FROM transaction_change WHERE organization_id = space;
    DELETE FROM financial_transaction WHERE organization_id = space AND corrects_transaction_id IS NOT NULL;
    DELETE FROM financial_transaction WHERE organization_id = space;
    DELETE FROM import_error WHERE import_job_id IN (SELECT id FROM import_job WHERE organization_id = space);
    DELETE FROM import_file WHERE import_job_id IN (SELECT id FROM import_job WHERE organization_id = space);
    DELETE FROM import_job WHERE organization_id = space;
    DELETE FROM financial_account WHERE organization_id = space;
    DELETE FROM financial_source WHERE organization_id = space;
    DELETE FROM transaction_category WHERE organization_id = space;
    DELETE FROM organization_member WHERE organization_id = space;
    DELETE FROM organization WHERE id = space;
    PERFORM set_config('koraya.purging_space', '', true);
END;
$$;
REVOKE ALL ON FUNCTION purge_personal_space(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION purge_personal_space(uuid) TO fincore_system;

-- ---------------------------------------------------------------- full history of declared values

-- A declared description is up to 500 characters; its history must not truncate it.
ALTER TABLE transaction_change ALTER COLUMN old_value TYPE VARCHAR(500), ALTER COLUMN new_value TYPE VARCHAR(500);
