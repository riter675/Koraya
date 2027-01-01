-- Product intelligence (ADR-0026): usage measurement by consent, feature flags, notification centre, guidance.
-- Nothing here stores an amount, a label, a counterparty, a category or a file name.

-- ---------------------------------------------------------------- usage measurement

-- One explicit choice per person. No row = never asked = not measured.
CREATE TABLE usage_consent (
    user_id    UUID PRIMARY KEY REFERENCES app_user (id),
    granted    BOOLEAN     NOT NULL,
    decided_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Pseudonymous usage events (HMAC keys, never ids). Separate from audit_event, whose purpose is evidence.
CREATE TABLE product_event (
    event_id       UUID PRIMARY KEY,
    occurred_at    TIMESTAMPTZ NOT NULL,
    name           VARCHAR(40) NOT NULL CHECK (name ~ '^[a-z_]+$'),
    schema_version SMALLINT    NOT NULL DEFAULT 1,
    subject_key    CHAR(64)    NOT NULL,
    space_key      CHAR(64)    NOT NULL,
    space_kind     VARCHAR(10) NOT NULL CHECK (space_kind IN ('BUSINESS', 'PERSONAL')),
    properties     JSONB       NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(properties) = 'object'),
    experiments    JSONB       NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(experiments) = 'object')
);
CREATE INDEX product_event_space_idx ON product_event (space_key, occurred_at);
CREATE INDEX product_event_subject_idx ON product_event (subject_key);
CREATE INDEX product_event_time_idx ON product_event (occurred_at);
-- Tenant requests have no business reading or writing usage events: only the worker (system role) does.
REVOKE ALL ON TABLE product_event FROM fincore_app;
-- The tenant role reads the choice before queuing an event; only the person's own request changes it.
REVOKE INSERT, UPDATE, DELETE ON TABLE usage_consent FROM fincore_app;

-- ---------------------------------------------------------------- feature flags and experiments

-- A missing row means the default declared in code. EXPERIMENT: spaces outside the rollout are the control group.
CREATE TABLE feature_flag (
    flag_key        VARCHAR(60) PRIMARY KEY CHECK (flag_key ~ '^[a-z0-9_.]+$'),
    kind            VARCHAR(12) NOT NULL DEFAULT 'RELEASE' CHECK (kind IN ('RELEASE', 'EXPERIMENT')),
    enabled         BOOLEAN     NOT NULL,
    rollout_percent SMALLINT    NOT NULL DEFAULT 100 CHECK (rollout_percent BETWEEN 0 AND 100),
    note            VARCHAR(300),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Operators change flags (runbook); the running application only reads them.
REVOKE INSERT, UPDATE, DELETE ON TABLE feature_flag FROM fincore_app, fincore_system;

-- ---------------------------------------------------------------- notification centre

-- Per person. A missing row means the default declared in code (NotificationKind).
CREATE TABLE notification_preference (
    user_id    UUID        NOT NULL REFERENCES app_user (id),
    kind       VARCHAR(30) NOT NULL,
    in_app     BOOLEAN     NOT NULL,
    email      BOOLEAN     NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, kind)
);

-- Generic facts only: the kind, never the content. The screen behind the link shows the figures after authorization.
CREATE TABLE notification (
    id              UUID PRIMARY KEY,
    organization_id UUID        NOT NULL REFERENCES organization (id) ON DELETE CASCADE,
    user_id         UUID        NOT NULL REFERENCES app_user (id),
    kind            VARCHAR(30) NOT NULL,
    period          CHAR(7)     CHECK (period ~ '^[0-9]{4}-[0-9]{2}$'),
    dedup_key       VARCHAR(80) NOT NULL,
    in_app          BOOLEAN     NOT NULL,
    emailed         BOOLEAN     NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    read_at         TIMESTAMPTZ,
    UNIQUE (user_id, dedup_key),
    CHECK (in_app OR emailed)
);
CREATE INDEX notification_user_idx ON notification (user_id, created_at DESC);

-- ---------------------------------------------------------------- guidance

CREATE TABLE first_steps_dismissal (
    organization_id UUID        NOT NULL REFERENCES organization (id) ON DELETE CASCADE,
    user_id         UUID        NOT NULL REFERENCES app_user (id),
    dismissed_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (organization_id, user_id)
);

-- "This month was looked at", by whom and with what left open. Not an accounting close: it locks nothing.
CREATE TABLE month_review (
    organization_id UUID        NOT NULL REFERENCES organization (id) ON DELETE CASCADE,
    month           CHAR(7)     NOT NULL CHECK (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
    completed_by    UUID        NOT NULL REFERENCES app_user (id),
    completed_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    open_items      SMALLINT    NOT NULL CHECK (open_items >= 0),
    PRIMARY KEY (organization_id, month)
);

CREATE TABLE insight_feedback (
    organization_id UUID        NOT NULL REFERENCES organization (id) ON DELETE CASCADE,
    user_id         UUID        NOT NULL REFERENCES app_user (id),
    insight         VARCHAR(30) NOT NULL,
    period          CHAR(7)     NOT NULL CHECK (period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
    useful          BOOLEAN     NOT NULL,
    answered_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (organization_id, user_id, insight, period)
);

DO $$
DECLARE
    t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['notification', 'first_steps_dismissal', 'month_review', 'insight_feedback']
    LOOP
        EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
        EXECUTE format('CREATE POLICY tenant_isolation ON %I TO fincore_app USING (organization_id = app_current_org()) '
                       'WITH CHECK (organization_id = app_current_org())', t);
        EXECUTE format('CREATE POLICY system_access ON %I TO fincore_system USING (true) WITH CHECK (true)', t);
    END LOOP;
END
$$;

-- ---------------------------------------------------------------- measures (definitions in docs/product/METRICS.md)

-- One row per measured space: when it was first seen and when it reached its activation criterion.
CREATE VIEW product_activation WITH (security_invoker = true) AS
WITH first_seen AS (
    SELECT space_key, space_kind, min(occurred_at) AS started_at FROM product_event GROUP BY space_key, space_kind
), facts AS (
    SELECT f.space_key, f.space_kind, f.started_at,
           min(e.occurred_at) FILTER (WHERE e.name = 'import_finished' AND e.properties ->> 'result' <> 'REJECTED') AS imported_at,
           min(e.occurred_at) FILTER (WHERE e.name IN ('match_decided', 'expense_decided')) AS decided_at,
           min(e.occurred_at) FILTER (WHERE e.name = 'balance_declared') AS balance_at,
           count(*) FILTER (WHERE e.name = 'operation_recorded' AND e.occurred_at < f.started_at + interval '7 days') AS operations_7d,
           count(DISTINCT (e.occurred_at AT TIME ZONE 'UTC')::date)
               FILTER (WHERE e.name = 'operation_recorded' AND e.occurred_at < f.started_at + interval '7 days') AS operation_days_7d
    FROM first_seen f JOIN product_event e ON e.space_key = f.space_key
    GROUP BY f.space_key, f.space_kind, f.started_at
)
SELECT space_key, space_kind, started_at,
       CASE space_kind
           WHEN 'BUSINESS' THEN coalesce(greatest(imported_at, decided_at) < started_at + interval '14 days' AND imported_at IS NOT NULL AND decided_at IS NOT NULL, false)
           ELSE coalesce(balance_at < started_at + interval '7 days', false) AND operations_7d >= 3 AND operation_days_7d >= 2
       END AS activated,
       -- Before this date the space has not had its full window: leave it out of a rate.
       started_at + CASE space_kind WHEN 'BUSINESS' THEN interval '14 days' ELSE interval '7 days' END AS window_ends_at
FROM first_seen JOIN facts USING (space_key, space_kind, started_at);

-- One row per space and cycle (week for PERSONAL, month for BUSINESS) in which a useful task was done.
CREATE VIEW product_useful_cycle WITH (security_invoker = true) AS
SELECT DISTINCT space_key, space_kind,
       date_trunc(CASE space_kind WHEN 'PERSONAL' THEN 'week' ELSE 'month' END, occurred_at AT TIME ZONE 'UTC')::date AS cycle_start
FROM product_event
WHERE (space_kind = 'PERSONAL' AND name IN ('operation_recorded', 'balance_declared'))
   OR (space_kind = 'BUSINESS' AND name IN ('import_finished', 'match_decided', 'expense_decided', 'month_review_completed'));
REVOKE ALL ON product_activation, product_useful_cycle FROM fincore_app;
