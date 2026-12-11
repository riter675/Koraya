-- V3: an organization can require two-factor authentication from every member. Members whose current session
-- was not verified with a second factor are refused (403 MFA_REQUIRED_BY_ORGANIZATION) until they enable it.
ALTER TABLE organization ADD COLUMN require_mfa BOOLEAN NOT NULL DEFAULT false;
