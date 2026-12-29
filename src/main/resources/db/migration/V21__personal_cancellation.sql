-- KORAYA Personnel P3 (decision D1 and P1 review R1, R6): definitive, traceable cancellation of declared operations
-- and transfers, correction of a transfer by replacement, and transfers that can no longer be rewritten.
--
-- A cancellation never deletes anything: the original row stays with its values and history, gains who cancelled
-- it, when and why, and is excluded from every total at the same instant. It cannot be undone, cancelled twice or
-- edited afterwards. Only declared (MANUAL) rows are cancelled; an imported row is excluded or corrected instead.

-- ---------------------------------------------------------------- operations

ALTER TABLE financial_transaction
    ADD COLUMN cancelled_at        TIMESTAMPTZ,
    ADD COLUMN cancelled_by        UUID REFERENCES app_user (id),
    ADD COLUMN cancellation_reason VARCHAR(500),
    -- All three together; a cancelled row is a declared one and is excluded.
    ADD CONSTRAINT financial_transaction_cancellation_shape CHECK (
        (cancelled_at IS NULL AND cancelled_by IS NULL AND cancellation_reason IS NULL)
        OR (cancelled_at IS NOT NULL AND cancelled_by IS NOT NULL AND char_length(btrim(cancellation_reason)) BETWEEN 3 AND 500
            AND origin = 'MANUAL' AND excluded_at IS NOT NULL));

CREATE INDEX financial_transaction_cancelled_idx ON financial_transaction (organization_id, cancelled_at DESC) WHERE cancelled_at IS NOT NULL;

-- V20 insert guard, plus: a row is born uncancelled.
CREATE OR REPLACE FUNCTION financial_transaction_insert_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    target financial_transaction%ROWTYPE;
BEGIN
    IF NEW.origin = 'MANUAL' AND NOT is_personal_space(NEW.organization_id) THEN
        RAISE EXCEPTION 'manual transactions exist in personal spaces only' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NEW.excluded_at IS NOT NULL OR NEW.cancelled_at IS NOT NULL THEN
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

-- V20 guard, plus: (1) a cancelled row never changes again; (2) the legs of a cancelled transfer may be excluded,
-- which is how the transfer's cancellation reaches them. Every V20 rule is kept word for word.
CREATE OR REPLACE FUNCTION financial_transaction_guard() RETURNS trigger AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF current_setting('koraya.purging_space', true) = OLD.organization_id::text AND acting_as_schema_owner() THEN
            RETURN OLD;
        END IF;
        RAISE EXCEPTION '% transactions cannot be deleted', CASE OLD.origin WHEN 'IMPORT' THEN 'imported' ELSE 'declared' END
            USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF OLD.cancelled_at IS NOT NULL THEN
        RAISE EXCEPTION 'a cancelled transaction never changes' USING ERRCODE = 'check_violation';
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
    -- A cancellation comes with values that do not move: it records the row as it stands.
    IF NEW.cancelled_at IS NOT NULL AND (
          NEW.booking_date IS DISTINCT FROM OLD.booking_date OR NEW.value_date IS DISTINCT FROM OLD.value_date
          OR NEW.amount_minor IS DISTINCT FROM OLD.amount_minor OR NEW.description IS DISTINCT FROM OLD.description
          OR NEW.transaction_type IS DISTINCT FROM OLD.transaction_type OR NEW.category_id IS DISTINCT FROM OLD.category_id) THEN
        RAISE EXCEPTION 'a transaction is cancelled as it stands' USING ERRCODE = 'check_violation';
    END IF;
    IF (NEW.excluded_at IS NOT NULL OR sign(NEW.amount_minor) <> sign(OLD.amount_minor))
       AND EXISTS (SELECT 1 FROM transfer WHERE (outgoing_transaction_id = OLD.id OR incoming_transaction_id = OLD.id)
                                            AND (cancelled_at IS NULL OR sign(NEW.amount_minor) <> sign(OLD.amount_minor))) THEN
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

-- ---------------------------------------------------------------- transfers

ALTER TABLE transfer
    ADD COLUMN cancelled_at         TIMESTAMPTZ,
    ADD COLUMN cancelled_by         UUID REFERENCES app_user (id),
    ADD COLUMN cancellation_reason  VARCHAR(500),
    -- The transfer this one corrects: that one is cancelled, this one carries the right values.
    ADD COLUMN replaces_transfer_id UUID,
    ADD CONSTRAINT transfer_cancellation_shape CHECK (
        (cancelled_at IS NULL AND cancelled_by IS NULL AND cancellation_reason IS NULL)
        OR (cancelled_at IS NOT NULL AND cancelled_by IS NOT NULL AND char_length(btrim(cancellation_reason)) BETWEEN 3 AND 500)),
    ADD CONSTRAINT transfer_replaces_fk FOREIGN KEY (organization_id, replaces_transfer_id) REFERENCES transfer (organization_id, id),
    ADD CONSTRAINT transfer_replaces_other CHECK (replaces_transfer_id IS DISTINCT FROM id);
-- A transfer is replaced once at most.
CREATE UNIQUE INDEX transfer_replaces_uq ON transfer (replaces_transfer_id) WHERE replaces_transfer_id IS NOT NULL;

-- V20 shape on INSERT, plus: born uncancelled, and a replacement points to a cancelled transfer of the same space.
-- On UPDATE (R1), a transfer is immutable except for its cancellation, recorded once: created_by, created_at and the
-- legs can no longer be rewritten by any code path.
CREATE OR REPLACE FUNCTION transfer_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
    o financial_transaction%ROWTYPE;
    i financial_transaction%ROWTYPE;
BEGIN
    IF TG_OP = 'UPDATE' THEN
        IF NEW.id IS DISTINCT FROM OLD.id OR NEW.organization_id IS DISTINCT FROM OLD.organization_id
           OR NEW.outgoing_transaction_id IS DISTINCT FROM OLD.outgoing_transaction_id
           OR NEW.incoming_transaction_id IS DISTINCT FROM OLD.incoming_transaction_id
           OR NEW.created_by IS DISTINCT FROM OLD.created_by OR NEW.created_at IS DISTINCT FROM OLD.created_at
           OR NEW.replaces_transfer_id IS DISTINCT FROM OLD.replaces_transfer_id THEN
            RAISE EXCEPTION 'a transfer is immutable' USING ERRCODE = 'insufficient_privilege';
        END IF;
        IF OLD.cancelled_at IS NOT NULL THEN
            RAISE EXCEPTION 'a cancelled transfer never changes' USING ERRCODE = 'check_violation';
        END IF;
        IF NEW.cancelled_at IS NULL THEN
            RAISE EXCEPTION 'a transfer is immutable' USING ERRCODE = 'insufficient_privilege';
        END IF;
        -- Only a transfer made of declared legs is cancelled; imported legs are unlinked instead.
        IF EXISTS (SELECT 1 FROM financial_transaction t WHERE t.id IN (OLD.outgoing_transaction_id, OLD.incoming_transaction_id)
                                                          AND t.origin <> 'MANUAL') THEN
            RAISE EXCEPTION 'a transfer with an imported leg is unlinked, not cancelled' USING ERRCODE = 'check_violation';
        END IF;
        RETURN NEW;
    END IF;

    IF NOT is_personal_space(NEW.organization_id) THEN
        RAISE EXCEPTION 'transfers exist in personal spaces only' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NEW.cancelled_at IS NOT NULL THEN
        RAISE EXCEPTION 'a transfer is created active' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.replaces_transfer_id IS NOT NULL AND NOT EXISTS (
          SELECT 1 FROM transfer r WHERE r.id = NEW.replaces_transfer_id AND r.organization_id = NEW.organization_id AND r.cancelled_at IS NOT NULL) THEN
        RAISE EXCEPTION 'a replacement corrects a cancelled transfer of the same space' USING ERRCODE = 'check_violation';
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

-- A cancelled transfer is history: it is never unlinked (deleted), except by the account-closure purge.
-- Not SECURITY DEFINER: acting_as_schema_owner() must see the real caller, so only the purge function (which runs as
-- the schema owner) passes, never a runtime role that set the marker itself.
CREATE FUNCTION transfer_delete_guard() RETURNS trigger
    LANGUAGE plpgsql SET search_path = public, pg_temp
AS $$
BEGIN
    IF current_setting('koraya.purging_space', true) = OLD.organization_id::text AND acting_as_schema_owner() THEN
        RETURN OLD;
    END IF;
    IF OLD.cancelled_at IS NOT NULL OR EXISTS (SELECT 1 FROM transfer r WHERE r.replaces_transfer_id = OLD.id) THEN
        RAISE EXCEPTION 'a cancelled transfer is kept' USING ERRCODE = 'check_violation';
    END IF;
    RETURN OLD;
END;
$$;
CREATE TRIGGER transfer_keep_cancelled BEFORE DELETE ON transfer FOR EACH ROW EXECUTE FUNCTION transfer_delete_guard();
