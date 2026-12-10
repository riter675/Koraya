-- V2 lot B: reference data can be renamed and archived, budgets can be revised.
-- Optimistic concurrency (If-Match) needs a version on every editable row.
ALTER TABLE financial_source     ADD COLUMN version BIGINT NOT NULL DEFAULT 0, ADD COLUMN updated_at TIMESTAMPTZ;
ALTER TABLE financial_account    ADD COLUMN version BIGINT NOT NULL DEFAULT 0, ADD COLUMN updated_at TIMESTAMPTZ;
ALTER TABLE transaction_category ADD COLUMN version BIGINT NOT NULL DEFAULT 0, ADD COLUMN updated_at TIMESTAMPTZ;
ALTER TABLE budget               ADD COLUMN version BIGINT NOT NULL DEFAULT 0, ADD COLUMN updated_at TIMESTAMPTZ;

-- Budget revisions: an amount or a period never changes without leaving the previous values, the author and the reason.
-- Consumption is still computed from expenses on read; the revision keeps what the budget said at each version.
CREATE TABLE budget_revision (
    id              UUID PRIMARY KEY,
    organization_id UUID         NOT NULL,
    budget_id       UUID         NOT NULL,
    version         BIGINT       NOT NULL,
    change          VARCHAR(10)  NOT NULL CHECK (change IN ('CREATED', 'UPDATED', 'ARCHIVED')),
    changed_by      UUID         NOT NULL REFERENCES app_user (id),
    changed_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    reason          VARCHAR(500),
    previous        JSONB,
    current         JSONB        NOT NULL,
    FOREIGN KEY (organization_id, budget_id) REFERENCES budget (organization_id, id),
    UNIQUE (budget_id, version, change),
    CHECK (change = 'CREATED' OR previous IS NOT NULL)
);
CREATE INDEX budget_revision_budget_idx ON budget_revision (organization_id, budget_id, changed_at);

ALTER TABLE budget_revision ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON budget_revision TO fincore_app
    USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
CREATE POLICY system_access ON budget_revision TO fincore_system USING (true) WITH CHECK (true);

-- Archiving a category checks for open expenses and active budgets on it.
CREATE INDEX expense_org_category_open_idx ON expense (organization_id, category_id) WHERE status IN ('DRAFT', 'SUBMITTED');
