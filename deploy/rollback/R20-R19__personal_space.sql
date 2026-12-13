-- Rollback of V20 and V19 (KORAYA Personnel foundations) to schema version 18.
--
-- Run as the schema owner (migration user), in ONE transaction, with the application stopped and the previous
-- application version (V18 schema) ready to start. Back up the database first.
--   psql -v ON_ERROR_STOP=1 --single-transaction -f R20-R19__personal_space.sql
--
-- It refuses, and changes nothing, while any personal data exists: a rollback must never silently destroy a person's
-- records. Close or erase the personal spaces first (purge_personal_space via account closure), then run it.
-- Tested by PersonalRollbackIT: migrate -> rollback -> migrate again on a fresh database.

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM organization WHERE kind = 'PERSONAL') THEN
        RAISE EXCEPTION 'rollback refused: personal spaces exist (% found)', (SELECT count(*) FROM organization WHERE kind = 'PERSONAL');
    END IF;
    IF EXISTS (SELECT 1 FROM financial_transaction WHERE origin <> 'IMPORT' OR excluded_at IS NOT NULL OR corrects_transaction_id IS NOT NULL)
       OR EXISTS (SELECT 1 FROM transfer) OR EXISTS (SELECT 1 FROM balance_declaration) THEN
        RAISE EXCEPTION 'rollback refused: declared operations, exclusions, transfers or balance declarations exist';
    END IF;
    IF EXISTS (SELECT 1 FROM financial_source WHERE type = 'CASH') THEN
        RAISE EXCEPTION 'rollback refused: CASH sources exist (unknown to version 18)';
    END IF;
    IF EXISTS (SELECT 1 FROM transaction_change WHERE length(old_value) > 200 OR length(new_value) > 200) THEN
        RAISE EXCEPTION 'rollback refused: change history holds values longer than 200 characters';
    END IF;
END
$$;

-- Triggers and the tables V19 created.
DROP TRIGGER organization_kind_immutable ON organization;
DROP TRIGGER organization_member_personal_guard ON organization_member;
DO $$
DECLARE
    t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['organization_invitation', 'api_key', 'webhook_endpoint', 'supplier', 'expense', 'budget',
                             'reconciliation_run', 'reconciliation_match', 'reconciliation_exception']
    LOOP
        EXECUTE format('DROP TRIGGER %I ON %I', t || '_business_only', t);
    END LOOP;
END
$$;
DROP TRIGGER financial_transaction_insert_rules ON financial_transaction;
DROP TABLE transfer;
DROP TABLE balance_declaration;

-- The V4 immutability guard, word for word.
CREATE OR REPLACE FUNCTION financial_transaction_guard() RETURNS trigger AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'imported transactions cannot be deleted' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NEW.organization_id IS DISTINCT FROM OLD.organization_id OR NEW.account_id IS DISTINCT FROM OLD.account_id
       OR NEW.import_job_id IS DISTINCT FROM OLD.import_job_id OR NEW.external_ref IS DISTINCT FROM OLD.external_ref
       OR NEW.booking_date IS DISTINCT FROM OLD.booking_date OR NEW.value_date IS DISTINCT FROM OLD.value_date
       OR NEW.amount_minor IS DISTINCT FROM OLD.amount_minor OR NEW.currency IS DISTINCT FROM OLD.currency
       OR NEW.description IS DISTINCT FROM OLD.description OR NEW.dedup_fingerprint IS DISTINCT FROM OLD.dedup_fingerprint
       OR NEW.original_data IS DISTINCT FROM OLD.original_data OR NEW.source_row_number IS DISTINCT FROM OLD.source_row_number THEN
        RAISE EXCEPTION 'imported transaction facts are immutable' USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP FUNCTION purge_personal_space(uuid);
DROP FUNCTION transfer_guard();
DROP FUNCTION balance_declaration_guard();
DROP FUNCTION financial_transaction_insert_guard();
DROP FUNCTION business_only_guard();
DROP FUNCTION personal_space_member_guard();
DROP FUNCTION organization_kind_guard();
DROP FUNCTION acting_as_schema_owner();

-- Transactions.
DROP INDEX financial_transaction_org_active_date_idx;
DROP INDEX financial_transaction_one_correction_uq;
ALTER TABLE financial_transaction
    DROP CONSTRAINT financial_transaction_account_currency_fk,
    DROP CONSTRAINT financial_transaction_corrects_fk,
    DROP CONSTRAINT financial_transaction_correction_shape,
    DROP CONSTRAINT financial_transaction_exclusion_reason,
    DROP CONSTRAINT financial_transaction_origin_shape,
    DROP COLUMN corrects_transaction_id,
    DROP COLUMN exclusion_reason,
    DROP COLUMN excluded_at,
    DROP COLUMN recorded_by,
    DROP COLUMN origin,
    ALTER COLUMN import_job_id SET NOT NULL,
    ALTER COLUMN source_row_number SET NOT NULL;
DROP INDEX financial_account_currency_uq;

ALTER TABLE financial_source DROP CONSTRAINT financial_source_type_check;
ALTER TABLE financial_source ADD CONSTRAINT financial_source_type_check
    CHECK (type IN ('BANK', 'MOBILE_MONEY', 'PAYMENT_PROVIDER', 'INTERNAL_BOOKS', 'OTHER'));

ALTER TABLE transaction_change ALTER COLUMN old_value TYPE VARCHAR(200), ALTER COLUMN new_value TYPE VARCHAR(200);

-- Space kind.
DROP FUNCTION is_personal_space(uuid);
DROP INDEX organization_one_personal_space_uq;
ALTER TABLE organization DROP COLUMN kind;

-- Flyway history: the schema is back at version 18.
DELETE FROM flyway_schema_history WHERE version IN ('19', '20');
