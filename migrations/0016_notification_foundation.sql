-- Phase 1: tenant-safe notification rules and stable per-recipient deliveries.
-- Existing global rules become company-specific only for users who still belong
-- to each company. Inactive users are retained in settings but never delivered.
ALTER TABLE notification_rules ADD COLUMN company_id integer;
CREATE TEMP TABLE notification_rule_company_backfill ON COMMIT DROP AS
SELECT DISTINCT n.event_type, n.recipient_user_id, r.company_id,
       bool_or(n.is_enabled) AS is_enabled
FROM notification_rules n
JOIN user_company_roles r ON r.user_id = n.recipient_user_id
WHERE r.company_id > 0
GROUP BY n.event_type, n.recipient_user_id, r.company_id;
-- The legacy global uniqueness index conflicts with per-company rules.
DROP INDEX notification_rules_event_user_uniq;
DELETE FROM notification_rules;
INSERT INTO notification_rules (company_id, event_type, recipient_user_id, is_enabled)
SELECT company_id, event_type, recipient_user_id, is_enabled
FROM notification_rule_company_backfill;
ALTER TABLE notification_rules ALTER COLUMN company_id SET NOT NULL;
CREATE UNIQUE INDEX notification_rules_company_event_recipient_uidx
  ON notification_rules (company_id, event_type, recipient_user_id);
CREATE INDEX notification_rules_company_event_idx
  ON notification_rules (company_id, event_type);
ALTER TABLE notifications ADD COLUMN idempotency_key text;
CREATE UNIQUE INDEX notifications_company_recipient_idempotency_uidx
  ON notifications (company_id, recipient_user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;
CREATE INDEX notifications_recipient_company_created_idx
  ON notifications (recipient_user_id, company_id, created_at DESC);
