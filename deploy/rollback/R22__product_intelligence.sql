-- Rollback of V22 (product intelligence, ADR-0026) to schema version 21.
--
-- Run as the schema owner (migration user), in ONE transaction, with the application stopped and the previous
-- application version (V21 schema) ready to start. Back up the database first.
--   psql -v ON_ERROR_STOP=1 --single-transaction -f R22__product_intelligence.sql
--
-- It loses usage choices and events, reminders and their choices, month reviews and feedback. No financial table is touched.
-- Tested by PersonalRollbackIT.

DROP VIEW product_useful_cycle;
DROP VIEW product_activation;
DROP TABLE insight_feedback, month_review, first_steps_dismissal, notification, notification_preference, feature_flag, product_event, usage_consent;
DELETE FROM flyway_schema_history WHERE version = '22';
