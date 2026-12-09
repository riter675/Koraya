-- Financial data: sources, accounts, import jobs, imported transaction registry.
-- The registry records OBSERVED transactions. It is NOT a ledger (see ADR-0002).

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE financial_source (
    id              UUID PRIMARY KEY,
    organization_id UUID         NOT NULL REFERENCES organization (id),
    name            VARCHAR(120) NOT NULL,
    type            VARCHAR(30)  NOT NULL CHECK (type IN ('BANK', 'MOBILE_MONEY', 'PAYMENT_PROVIDER', 'INTERNAL_BOOKS', 'OTHER')),
    created_by      UUID         NOT NULL REFERENCES app_user (id),
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    archived_at     TIMESTAMPTZ,
    UNIQUE (organization_id, id)
);
CREATE UNIQUE INDEX financial_source_name_uq ON financial_source (organization_id, lower(name)) WHERE archived_at IS NULL;

CREATE TABLE financial_account (
    id                 UUID PRIMARY KEY,
    organization_id    UUID         NOT NULL,
    source_id          UUID         NOT NULL,
    name               VARCHAR(120) NOT NULL,
    currency           CHAR(3)      NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
    -- Only the last 4 characters of an external account identifier are kept.
    identifier_last4   VARCHAR(4),
    created_by         UUID         NOT NULL REFERENCES app_user (id),
    created_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
    archived_at        TIMESTAMPTZ,
    UNIQUE (organization_id, id),
    -- Composite FK: an account can only belong to a source of the SAME organization.
    FOREIGN KEY (organization_id, source_id) REFERENCES financial_source (organization_id, id)
);
CREATE UNIQUE INDEX financial_account_name_uq ON financial_account (source_id, lower(name)) WHERE archived_at IS NULL;

CREATE TABLE import_job (
    id               UUID PRIMARY KEY,
    organization_id  UUID         NOT NULL,
    account_id       UUID         NOT NULL,
    uploaded_by      UUID         NOT NULL REFERENCES app_user (id),
    file_name        VARCHAR(255) NOT NULL,
    file_size        BIGINT       NOT NULL CHECK (file_size > 0),
    file_sha256      CHAR(64)     NOT NULL,
    format           VARCHAR(10)  NOT NULL CHECK (format IN ('CSV', 'XLSX')),
    mapping          JSONB        NOT NULL,
    allow_partial    BOOLEAN      NOT NULL,
    scan_status      VARCHAR(20)  NOT NULL CHECK (scan_status IN ('NOT_CONFIGURED', 'CLEAN', 'INFECTED', 'ERROR')),
    status           VARCHAR(30)  NOT NULL CHECK (status IN ('PENDING', 'PROCESSING', 'COMPLETED', 'COMPLETED_WITH_ERRORS', 'REJECTED', 'FAILED')),
    total_rows       INT,
    accepted_rows    INT,
    duplicate_rows   INT,
    rejected_rows    INT,
    failure_reason   VARCHAR(500),
    attempts         INT          NOT NULL DEFAULT 0,
    created_at       TIMESTAMPTZ  NOT NULL DEFAULT now(),
    started_at       TIMESTAMPTZ,
    completed_at     TIMESTAMPTZ,
    UNIQUE (organization_id, id),
    FOREIGN KEY (organization_id, account_id) REFERENCES financial_account (organization_id, id),
    CHECK (status NOT IN ('COMPLETED', 'COMPLETED_WITH_ERRORS')
           OR (total_rows IS NOT NULL AND accepted_rows + duplicate_rows + rejected_rows = total_rows))
);
CREATE INDEX import_job_org_time_idx ON import_job (organization_id, created_at DESC);
-- The same file cannot be imported twice into an account (unless the earlier attempt was rejected/failed).
CREATE UNIQUE INDEX import_job_file_uq ON import_job (account_id, file_sha256)
    WHERE status IN ('PENDING', 'PROCESSING', 'COMPLETED', 'COMPLETED_WITH_ERRORS');

-- Original uploaded bytes, kept for evidence and reprocessing.
CREATE TABLE import_file (
    import_job_id UUID PRIMARY KEY REFERENCES import_job (id),
    content       BYTEA NOT NULL
);

CREATE TABLE import_error (
    id              BIGSERIAL PRIMARY KEY,
    import_job_id   UUID         NOT NULL REFERENCES import_job (id),
    organization_id UUID         NOT NULL,
    row_number      INT          NOT NULL,
    error_code      VARCHAR(40)  NOT NULL,
    message         VARCHAR(500) NOT NULL,
    raw_row         JSONB
);
CREATE INDEX import_error_job_idx ON import_error (import_job_id, row_number);

CREATE TABLE transaction_category (
    id              UUID PRIMARY KEY,
    organization_id UUID         NOT NULL REFERENCES organization (id),
    name            VARCHAR(80)  NOT NULL,
    kind            VARCHAR(10)  NOT NULL CHECK (kind IN ('INCOME', 'EXPENSE', 'ANY')),
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    archived_at     TIMESTAMPTZ,
    UNIQUE (organization_id, id)
);
CREATE UNIQUE INDEX transaction_category_name_uq ON transaction_category (organization_id, lower(name)) WHERE archived_at IS NULL;

CREATE TABLE financial_transaction (
    id                 UUID PRIMARY KEY,
    organization_id    UUID          NOT NULL,
    account_id         UUID          NOT NULL,
    import_job_id      UUID          NOT NULL,
    source_row_number  INT           NOT NULL,
    external_ref       VARCHAR(140),
    booking_date       DATE          NOT NULL,
    value_date         DATE,
    amount_minor       BIGINT        NOT NULL CHECK (amount_minor <> 0),
    currency           CHAR(3)       NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
    description        VARCHAR(500)  NOT NULL,
    transaction_type   VARCHAR(60),
    dedup_fingerprint  CHAR(64)      NOT NULL,
    original_data      JSONB         NOT NULL,
    -- Annotation fields (mutable, audited): category, internal reference.
    category_id        UUID,
    internal_reference VARCHAR(140),
    created_at         TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at         TIMESTAMPTZ   NOT NULL DEFAULT now(),
    version            BIGINT        NOT NULL DEFAULT 0,
    UNIQUE (organization_id, id),
    FOREIGN KEY (organization_id, account_id) REFERENCES financial_account (organization_id, id),
    FOREIGN KEY (organization_id, import_job_id) REFERENCES import_job (organization_id, id),
    FOREIGN KEY (organization_id, category_id) REFERENCES transaction_category (organization_id, id)
);
-- Duplicate protection (IMP-003): the external reference wins when present, the fingerprint otherwise.
CREATE UNIQUE INDEX financial_transaction_ref_uq ON financial_transaction (account_id, external_ref) WHERE external_ref IS NOT NULL;
CREATE UNIQUE INDEX financial_transaction_fp_uq ON financial_transaction (account_id, dedup_fingerprint);
CREATE INDEX financial_transaction_org_date_idx ON financial_transaction (organization_id, booking_date DESC, id);
CREATE INDEX financial_transaction_account_date_idx ON financial_transaction (account_id, booking_date);
CREATE INDEX financial_transaction_org_amount_idx ON financial_transaction (organization_id, amount_minor);
CREATE INDEX financial_transaction_desc_trgm_idx ON financial_transaction USING gin (description gin_trgm_ops);

-- Imported facts are immutable: only annotation fields may change. Corrections are separate,
-- audited records; this trigger makes the rule hold even for buggy or malicious SQL.
CREATE FUNCTION financial_transaction_guard() RETURNS trigger AS $$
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

CREATE TRIGGER financial_transaction_immutable BEFORE UPDATE OR DELETE ON financial_transaction
    FOR EACH ROW EXECUTE FUNCTION financial_transaction_guard();

CREATE TABLE transaction_comment (
    id              UUID PRIMARY KEY,
    organization_id UUID          NOT NULL,
    transaction_id  UUID          NOT NULL,
    author_id       UUID          NOT NULL REFERENCES app_user (id),
    body            VARCHAR(2000) NOT NULL,
    created_at      TIMESTAMPTZ   NOT NULL DEFAULT now(),
    FOREIGN KEY (organization_id, transaction_id) REFERENCES financial_transaction (organization_id, id)
);
CREATE INDEX transaction_comment_tx_idx ON transaction_comment (transaction_id, created_at);

CREATE TABLE transaction_change (
    id              BIGSERIAL PRIMARY KEY,
    organization_id UUID         NOT NULL,
    transaction_id  UUID         NOT NULL,
    actor_user_id   UUID         NOT NULL REFERENCES app_user (id),
    field           VARCHAR(40)  NOT NULL,
    old_value       VARCHAR(200),
    new_value       VARCHAR(200),
    reason          VARCHAR(500),
    changed_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    FOREIGN KEY (organization_id, transaction_id) REFERENCES financial_transaction (organization_id, id)
);
CREATE INDEX transaction_change_tx_idx ON transaction_change (transaction_id, changed_at);
