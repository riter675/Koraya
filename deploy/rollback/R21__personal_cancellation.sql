-- Rollback of V21 (KORAYA Personnel P3: cancellation, transfer replacement, immutable transfers) to schema version 20.
--
-- Run as the schema owner (migration user), in ONE transaction, with the application stopped and the previous
-- application version (V20 schema) ready to start. Back up the database first.
--   psql -v ON_ERROR_STOP=1 --single-transaction -f R21__personal_cancellation.sql
--
-- It refuses, and changes nothing, while any cancellation or replacement exists: version 20 cannot represent them,
-- and a rollback must never silently turn a cancelled operation back into a counted one.
-- Tested by PersonalRollbackIT: migrate -> R21 -> R20-R19 -> migrate again on a fresh database.

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM financial_transaction WHERE cancelled_at IS NOT NULL)
       OR EXISTS (SELECT 1 FROM transfer WHERE cancelled_at IS NOT NULL OR replaces_transfer_id IS NOT NULL) THEN
        RAISE EXCEPTION 'rollback refused: cancelled operations or transfers exist';
    END IF;
END
$$;

DROP TRIGGER transfer_keep_cancelled ON transfer;
DROP FUNCTION transfer_delete_guard();
DROP INDEX transfer_replaces_uq;
ALTER TABLE transfer
    DROP CONSTRAINT transfer_replaces_other,
    DROP CONSTRAINT transfer_replaces_fk,
    DROP CONSTRAINT transfer_cancellation_shape,
    DROP COLUMN replaces_transfer_id,
    DROP COLUMN cancellation_reason,
    DROP COLUMN cancelled_by,
    DROP COLUMN cancelled_at;

DROP INDEX financial_transaction_cancelled_idx;
ALTER TABLE financial_transaction
    DROP CONSTRAINT financial_transaction_cancellation_shape,
    DROP COLUMN cancellation_reason,
    DROP COLUMN cancelled_by,
    DROP COLUMN cancelled_at;

-- The V20 functions, word for word.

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

-- Flyway history: the schema is back at version 20.
DELETE FROM flyway_schema_history WHERE version = '21';
