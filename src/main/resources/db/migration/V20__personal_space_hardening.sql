-- Hardening of V19 after the P1 review (ADR-0024, ADR-0025). Every rule below was already enforced by the services;
-- the database now enforces it too, so it holds against any code path, including a bug or direct SQL.

-- ---------------------------------------------------------------- the sole member stays a member

-- A personal space keeps its owner as an ACTIVE member: revoking it would leave a space nobody can reach. The space
-- disappears only with the account (purge_personal_space).
CREATE OR REPLACE FUNCTION personal_space_member_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
    creator uuid;
BEGIN
    SELECT created_by INTO creator FROM organization WHERE id = NEW.organization_id AND kind = 'PERSONAL';
    IF FOUND AND (NEW.user_id IS DISTINCT FROM creator OR NEW.role <> 'OWNER' OR NEW.status <> 'ACTIVE') THEN
        RAISE EXCEPTION 'a personal space belongs to its owner only' USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------- purge only at account closure

-- Same purge as V19, now refused unless the owner's account is already CLOSED: the closure marks the account closed,
-- then purges, in one transaction. A stray call (bug, injection in non-tenant code) cannot erase a living person's space.
CREATE OR REPLACE FUNCTION purge_personal_space(space uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
BEGIN
    IF NOT is_personal_space(space) THEN
        RAISE EXCEPTION 'only a personal space can be purged' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM organization o JOIN app_user u ON u.id = o.created_by WHERE o.id = space AND u.status = 'CLOSED') THEN
        RAISE EXCEPTION 'a personal space is purged only when its owner''s account is closed' USING ERRCODE = 'insufficient_privilege';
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

-- ---------------------------------------------------------------- transfers: what arrives never exceeds what left

CREATE OR REPLACE FUNCTION transfer_guard() RETURNS trigger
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
    -- Same currency: the difference is a fee, never a gain. Across currencies each leg keeps its own amount.
    IF o.currency = i.currency AND i.amount_minor > -o.amount_minor THEN
        RAISE EXCEPTION 'more cannot arrive than left in the same currency' USING ERRCODE = 'check_violation';
    END IF;
    IF EXISTS (SELECT 1 FROM transfer t WHERE t.id <> NEW.id AND (t.incoming_transaction_id = NEW.outgoing_transaction_id
                                                                 OR t.outgoing_transaction_id = NEW.incoming_transaction_id)) THEN
        RAISE EXCEPTION 'a transaction is a leg of one transfer at most' USING ERRCODE = 'unique_violation';
    END IF;
    RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------- corrections: the same money never counts twice

-- A correction replaces one imported row of the same account, which is already excluded when the correction is born.
CREATE OR REPLACE FUNCTION financial_transaction_insert_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    target financial_transaction%ROWTYPE;
BEGIN
    IF NEW.origin = 'MANUAL' AND NOT is_personal_space(NEW.organization_id) THEN
        RAISE EXCEPTION 'manual transactions exist in personal spaces only' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NEW.excluded_at IS NOT NULL THEN
        RAISE EXCEPTION 'a transaction is created included' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.corrects_transaction_id IS NOT NULL THEN
        SELECT * INTO target FROM financial_transaction WHERE id = NEW.corrects_transaction_id AND organization_id = NEW.organization_id;
        IF NOT FOUND OR target.origin <> 'IMPORT' OR target.account_id <> NEW.account_id OR target.excluded_at IS NULL THEN
            RAISE EXCEPTION 'a correction replaces an excluded imported transaction of the same account' USING ERRCODE = 'check_violation';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

-- V19 guard, plus: (1) a row and its active correction are never both counted; (2) a same-currency transfer leg
-- cannot be edited into a gain. Messages for imported rows are unchanged since V4.
CREATE OR REPLACE FUNCTION financial_transaction_guard() RETURNS trigger AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF current_setting('koraya.purging_space', true) = OLD.organization_id::text AND acting_as_schema_owner() THEN
            RETURN OLD;
        END IF;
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
    IF (NEW.excluded_at IS NOT NULL OR sign(NEW.amount_minor) <> sign(OLD.amount_minor))
       AND EXISTS (SELECT 1 FROM transfer WHERE outgoing_transaction_id = OLD.id OR incoming_transaction_id = OLD.id) THEN
        RAISE EXCEPTION 'a transfer leg cannot be excluded or change direction' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.amount_minor IS DISTINCT FROM OLD.amount_minor AND EXISTS (
          SELECT 1 FROM transfer x
          JOIN financial_transaction o ON o.id = x.outgoing_transaction_id
          JOIN financial_transaction i ON i.id = x.incoming_transaction_id
          WHERE (x.outgoing_transaction_id = OLD.id OR x.incoming_transaction_id = OLD.id) AND o.currency = i.currency
            AND (CASE WHEN i.id = OLD.id THEN NEW.amount_minor ELSE i.amount_minor END)
                > -(CASE WHEN o.id = OLD.id THEN NEW.amount_minor ELSE o.amount_minor END)) THEN
        RAISE EXCEPTION 'more cannot arrive than left in the same currency' USING ERRCODE = 'check_violation';
    END IF;
    IF OLD.excluded_at IS NOT NULL AND NEW.excluded_at IS NULL THEN
        IF EXISTS (SELECT 1 FROM financial_transaction k WHERE k.corrects_transaction_id = OLD.id AND k.excluded_at IS NULL) THEN
            RAISE EXCEPTION 'a corrected transaction cannot count while its correction does' USING ERRCODE = 'check_violation';
        END IF;
        IF NEW.corrects_transaction_id IS NOT NULL AND EXISTS (
              SELECT 1 FROM financial_transaction c WHERE c.id = NEW.corrects_transaction_id AND c.excluded_at IS NULL) THEN
            RAISE EXCEPTION 'a correction cannot count while the transaction it replaces does' USING ERRCODE = 'check_violation';
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
