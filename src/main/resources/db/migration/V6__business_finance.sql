-- Business finance: suppliers, expense approval workflow, budgets.
-- No payment is ever executed: "PAID" only RECORDS that a payment was made elsewhere (ADR-0002),
-- optionally linked to the imported transaction that evidences it.

CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE supplier (
    id              UUID PRIMARY KEY,
    organization_id UUID         NOT NULL REFERENCES organization (id),
    name            VARCHAR(160) NOT NULL,
    tax_id          VARCHAR(40),
    email           VARCHAR(254),
    phone           VARCHAR(20),
    notes           VARCHAR(1000),
    created_by      UUID         NOT NULL REFERENCES app_user (id),
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    archived_at     TIMESTAMPTZ,
    version         BIGINT       NOT NULL DEFAULT 0,
    UNIQUE (organization_id, id)
);
CREATE UNIQUE INDEX supplier_name_uq ON supplier (organization_id, lower(name)) WHERE archived_at IS NULL;
CREATE UNIQUE INDEX supplier_tax_id_uq ON supplier (organization_id, upper(tax_id)) WHERE archived_at IS NULL AND tax_id IS NOT NULL;

CREATE TABLE expense (
    id                     UUID PRIMARY KEY,
    organization_id        UUID          NOT NULL,
    supplier_id            UUID,
    category_id            UUID,
    description            VARCHAR(500)  NOT NULL,
    amount_minor           BIGINT        NOT NULL CHECK (amount_minor > 0),
    currency               CHAR(3)       NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
    expense_date           DATE          NOT NULL,
    due_date               DATE,
    invoice_reference      VARCHAR(100),
    status                 VARCHAR(20)   NOT NULL CHECK (status IN ('DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'PAID', 'CANCELLED')),
    created_by             UUID          NOT NULL REFERENCES app_user (id),
    created_at             TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at             TIMESTAMPTZ   NOT NULL DEFAULT now(),
    submitted_at           TIMESTAMPTZ,
    decided_by             UUID REFERENCES app_user (id),
    decided_at             TIMESTAMPTZ,
    decision_reason        VARCHAR(500),
    budget_override        BOOLEAN       NOT NULL DEFAULT false,
    payment_recorded_by    UUID REFERENCES app_user (id),
    payment_recorded_at    TIMESTAMPTZ,
    paid_on                DATE,
    payment_reference      VARCHAR(140),
    payment_transaction_id UUID,
    version                BIGINT        NOT NULL DEFAULT 0,
    UNIQUE (organization_id, id),
    FOREIGN KEY (organization_id, supplier_id) REFERENCES supplier (organization_id, id),
    FOREIGN KEY (organization_id, category_id) REFERENCES transaction_category (organization_id, id),
    FOREIGN KEY (organization_id, payment_transaction_id) REFERENCES financial_transaction (organization_id, id),
    CHECK (due_date IS NULL OR due_date >= expense_date),
    -- Four-eyes: whoever decides (approves/rejects) cannot be the author.
    CHECK (decided_by IS NULL OR decided_by <> created_by),
    -- State coherence: the columns required by each state are present.
    CHECK (status = 'DRAFT' OR submitted_at IS NOT NULL OR status = 'CANCELLED'),
    CHECK (status NOT IN ('APPROVED', 'REJECTED', 'PAID') OR (decided_by IS NOT NULL AND decided_at IS NOT NULL)),
    CHECK (status <> 'REJECTED' OR decision_reason IS NOT NULL),
    CHECK ((status = 'PAID') = (paid_on IS NOT NULL AND payment_recorded_by IS NOT NULL))
);
CREATE INDEX expense_org_status_idx ON expense (organization_id, status, expense_date DESC);
CREATE INDEX expense_org_category_idx ON expense (organization_id, category_id, currency, expense_date) WHERE status IN ('SUBMITTED', 'APPROVED', 'PAID');
CREATE INDEX expense_supplier_idx ON expense (organization_id, supplier_id);
-- An imported transaction can evidence the payment of at most one expense.
CREATE UNIQUE INDEX expense_payment_tx_uq ON expense (payment_transaction_id) WHERE payment_transaction_id IS NOT NULL;

CREATE TABLE budget (
    id              UUID PRIMARY KEY,
    organization_id UUID         NOT NULL,
    name            VARCHAR(120) NOT NULL,
    category_id     UUID         NOT NULL,
    currency        CHAR(3)      NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
    amount_minor    BIGINT       NOT NULL CHECK (amount_minor > 0),
    period_start    DATE         NOT NULL,
    period_end      DATE         NOT NULL,
    warning_threshold_pct SMALLINT NOT NULL DEFAULT 80 CHECK (warning_threshold_pct BETWEEN 1 AND 100),
    created_by      UUID         NOT NULL REFERENCES app_user (id),
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    archived_at     TIMESTAMPTZ,
    UNIQUE (organization_id, id),
    FOREIGN KEY (organization_id, category_id) REFERENCES transaction_category (organization_id, id),
    CHECK (period_end >= period_start AND period_end - period_start <= 366),
    -- Two active budgets for the same category and currency cannot cover overlapping days.
    CONSTRAINT budget_no_overlap EXCLUDE USING gist (
        organization_id WITH =, category_id WITH =, currency WITH =,
        daterange(period_start, period_end, '[]') WITH &&
    ) WHERE (archived_at IS NULL)
);
