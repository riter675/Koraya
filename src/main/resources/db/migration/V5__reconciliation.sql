-- Reconciliation engine: runs, matches between statement and book transactions, exceptions.

CREATE TABLE reconciliation_run (
    id                   UUID PRIMARY KEY,
    organization_id      UUID        NOT NULL,
    statement_account_id UUID        NOT NULL,
    book_account_id      UUID        NOT NULL,
    period_from          DATE        NOT NULL,
    period_to            DATE        NOT NULL,
    status               VARCHAR(20) NOT NULL CHECK (status IN ('COMPLETED', 'FAILED')),
    started_by           UUID        NOT NULL REFERENCES app_user (id),
    stats                JSONB       NOT NULL DEFAULT '{}'::jsonb,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    completed_at         TIMESTAMPTZ,
    UNIQUE (organization_id, id),
    CHECK (period_from <= period_to),
    CHECK (statement_account_id <> book_account_id),
    FOREIGN KEY (organization_id, statement_account_id) REFERENCES financial_account (organization_id, id),
    FOREIGN KEY (organization_id, book_account_id) REFERENCES financial_account (organization_id, id)
);

CREATE TABLE reconciliation_match (
    id                       UUID PRIMARY KEY,
    organization_id          UUID         NOT NULL,
    statement_transaction_id UUID         NOT NULL,
    book_transaction_id      UUID         NOT NULL,
    level                    VARCHAR(20)  NOT NULL CHECK (level IN ('EXACT', 'STRONG', 'APPROXIMATE', 'MANUAL')),
    confidence               INT          NOT NULL CHECK (confidence BETWEEN 0 AND 100),
    status                   VARCHAR(20)  NOT NULL CHECK (status IN ('PROPOSED', 'CONFIRMED', 'REJECTED', 'SUPERSEDED', 'REVERSED')),
    amount_difference_minor  BIGINT       NOT NULL,
    date_difference_days     INT          NOT NULL,
    run_id                   UUID,
    created_by               UUID REFERENCES app_user (id),
    created_at               TIMESTAMPTZ  NOT NULL DEFAULT now(),
    note                     VARCHAR(500),
    decided_by               UUID REFERENCES app_user (id),
    decided_at               TIMESTAMPTZ,
    reversed_by              UUID REFERENCES app_user (id),
    reversed_at              TIMESTAMPTZ,
    reversal_reason          VARCHAR(500),
    version                  BIGINT       NOT NULL DEFAULT 0,
    UNIQUE (organization_id, id),
    CHECK (statement_transaction_id <> book_transaction_id),
    CHECK (status <> 'REVERSED' OR (reversed_by IS NOT NULL AND reversed_at IS NOT NULL AND reversal_reason IS NOT NULL)),
    CHECK (status NOT IN ('CONFIRMED', 'REVERSED') OR decided_at IS NOT NULL),
    FOREIGN KEY (organization_id, statement_transaction_id) REFERENCES financial_transaction (organization_id, id),
    FOREIGN KEY (organization_id, book_transaction_id) REFERENCES financial_transaction (organization_id, id),
    FOREIGN KEY (organization_id, run_id) REFERENCES reconciliation_run (organization_id, id)
);
-- A transaction can be part of at most ONE confirmed match, whatever the concurrency.
CREATE UNIQUE INDEX reconciliation_match_stmt_confirmed_uq ON reconciliation_match (statement_transaction_id) WHERE status = 'CONFIRMED';
CREATE UNIQUE INDEX reconciliation_match_book_confirmed_uq ON reconciliation_match (book_transaction_id) WHERE status = 'CONFIRMED';
-- Repeated runs never duplicate an open proposal.
CREATE UNIQUE INDEX reconciliation_match_pair_proposed_uq ON reconciliation_match (statement_transaction_id, book_transaction_id) WHERE status = 'PROPOSED';
CREATE INDEX reconciliation_match_org_status_idx ON reconciliation_match (organization_id, status, created_at DESC);
CREATE INDEX reconciliation_match_book_idx ON reconciliation_match (book_transaction_id);

CREATE TABLE reconciliation_exception (
    id              UUID PRIMARY KEY,
    organization_id UUID        NOT NULL,
    run_id          UUID,
    transaction_id  UUID        NOT NULL,
    type            VARCHAR(30) NOT NULL CHECK (type IN ('MISSING_IN_BOOKS', 'MISSING_IN_STATEMENT', 'AMOUNT_MISMATCH', 'DATE_MISMATCH',
                                                         'MULTIPLE_CANDIDATES', 'REFERENCE_MISSING')),
    details         JSONB       NOT NULL DEFAULT '{}'::jsonb,
    status          VARCHAR(20) NOT NULL CHECK (status IN ('OPEN', 'RESOLVED')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    resolved_at     TIMESTAMPTZ,
    resolved_by     UUID REFERENCES app_user (id),
    resolution_note VARCHAR(500),
    FOREIGN KEY (organization_id, transaction_id) REFERENCES financial_transaction (organization_id, id),
    FOREIGN KEY (organization_id, run_id) REFERENCES reconciliation_run (organization_id, id)
);
CREATE UNIQUE INDEX reconciliation_exception_open_uq ON reconciliation_exception (transaction_id, type) WHERE status = 'OPEN';
CREATE INDEX reconciliation_exception_org_idx ON reconciliation_exception (organization_id, status, created_at DESC);
