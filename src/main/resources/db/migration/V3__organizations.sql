-- Organizations (tenants), memberships with roles, invitations.

CREATE TABLE organization (
    id                   UUID PRIMARY KEY,
    legal_name           VARCHAR(200) NOT NULL,
    trade_name           VARCHAR(200),
    rccm                 VARCHAR(60),
    tax_id               VARCHAR(60),
    country              CHAR(2)      NOT NULL CHECK (country ~ '^[A-Z]{2}$'),
    address              VARCHAR(500),
    sector               VARCHAR(100),
    phone                VARCHAR(20),
    email                VARCHAR(254),
    legal_representative VARCHAR(200),
    verification_status  VARCHAR(20)  NOT NULL DEFAULT 'UNVERIFIED'
                             CHECK (verification_status IN ('UNVERIFIED', 'PENDING', 'VERIFIED', 'REJECTED')),
    default_currency     CHAR(3)      NOT NULL DEFAULT 'XOF' CHECK (default_currency ~ '^[A-Z]{3}$'),
    timezone             VARCHAR(60)  NOT NULL DEFAULT 'Africa/Lome',
    locale               VARCHAR(10)  NOT NULL DEFAULT 'fr-TG',
    status               VARCHAR(20)  NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED')),
    created_by           UUID         NOT NULL REFERENCES app_user (id),
    created_at           TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at           TIMESTAMPTZ  NOT NULL DEFAULT now(),
    version              BIGINT       NOT NULL DEFAULT 0
);

CREATE TABLE organization_member (
    id              UUID PRIMARY KEY,
    organization_id UUID        NOT NULL REFERENCES organization (id),
    user_id         UUID        NOT NULL REFERENCES app_user (id),
    role            VARCHAR(30) NOT NULL CHECK (role IN ('OWNER', 'ADMINISTRATOR', 'FINANCE_MANAGER', 'ACCOUNTANT', 'OPERATOR', 'AUDITOR', 'VIEWER')),
    status          VARCHAR(20) NOT NULL CHECK (status IN ('ACTIVE', 'REVOKED')),
    joined_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    revoked_at      TIMESTAMPTZ,
    revoked_by      UUID REFERENCES app_user (id),
    version         BIGINT      NOT NULL DEFAULT 0,
    CHECK ((status = 'REVOKED') = (revoked_at IS NOT NULL))
);
-- One active membership per (organization, user); revoked rows are kept as history.
CREATE UNIQUE INDEX organization_member_active_uq ON organization_member (organization_id, user_id) WHERE status = 'ACTIVE';
CREATE INDEX organization_member_user_idx ON organization_member (user_id) WHERE status = 'ACTIVE';

CREATE TABLE organization_invitation (
    id              UUID PRIMARY KEY,
    organization_id UUID         NOT NULL REFERENCES organization (id),
    email_normalized VARCHAR(254) NOT NULL,
    role            VARCHAR(30)  NOT NULL,
    token_hash      BYTEA        NOT NULL UNIQUE,
    status          VARCHAR(20)  NOT NULL CHECK (status IN ('PENDING', 'ACCEPTED', 'REVOKED')),
    invited_by      UUID         NOT NULL REFERENCES app_user (id),
    accepted_by     UUID REFERENCES app_user (id),
    expires_at      TIMESTAMPTZ  NOT NULL,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX organization_invitation_pending_uq ON organization_invitation (organization_id, email_normalized) WHERE status = 'PENDING';
