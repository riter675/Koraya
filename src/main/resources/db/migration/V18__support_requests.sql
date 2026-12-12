-- Help centre: questions, bug reports and complaints sent by signed-in people. Per person, like push_device:
-- a request is about the product, not about an organization's books, so it carries no tenant column and no RLS.
-- The organization the person was working in is kept as context only (no foreign key: it may be deleted later).
CREATE TABLE support_request (
    id              UUID PRIMARY KEY,
    reference       VARCHAR(16)   NOT NULL UNIQUE,
    user_id         UUID          NOT NULL REFERENCES app_user (id),
    context_org_id  UUID,
    category        VARCHAR(16)   NOT NULL CHECK (category IN ('QUESTION', 'BUG', 'COMPLAINT', 'SUGGESTION')),
    subject         VARCHAR(150)  NOT NULL,
    message         VARCHAR(5000) NOT NULL,
    page            VARCHAR(300),
    status          VARCHAR(12)   NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'CLOSED')),
    created_at      TIMESTAMPTZ   NOT NULL DEFAULT now()
);
CREATE INDEX support_request_user_idx ON support_request (user_id, created_at DESC);
