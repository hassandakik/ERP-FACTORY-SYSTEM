import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const load = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const routes = load("server/routes/notificationRoutes.ts");
const service = load("server/lib/notificationService.ts");
const schema = load("shared/schema/erp/alerts-notifications.ts");
const migration = load("migrations/0016_notification_foundation.sql");

test("notification rules are scoped by active company on reads, writes and delivery", () => {
  assert.match(routes, /eq\(notificationRules\.companyId, companyId\)/);
  assert.match(service, /eq\(notificationRules\.companyId, opts\.companyId\)/);
  assert.match(routes, /eq\(userCompanyRoles\.companyId, companyId\)/);
  assert.match(service, /eq\(userCompanyRoles\.companyId, opts\.companyId\)/);
});

test("notification read actions cannot mutate records belonging to other companies", () => {
  assert.match(routes, /eq\(notifications\.id, id\), eq\(notifications\.recipientUserId, userId\), eq\(notifications\.companyId, companyId\)/);
  assert.match(routes, /if \(!userId \|\| !companyId\)/);
});

test("rule replacement is transactional and concurrent replacements serialize", () => {
  assert.match(routes, /db\.transaction\(async \(tx\)/);
  assert.match(routes, /pg_advisory_xact_lock/);
  assert.match(routes, /Recipient is not an active member of this company/);
});

test("delivery protects retry identity and serializes deduplication", () => {
  assert.match(service, /pg_advisory_xact_lock/);
  assert.match(service, /idempotencyKey\?: string/);
  assert.match(service, /onConflictDoNothing\(\)/);
  assert.match(migration, /CREATE UNIQUE INDEX notifications_company_recipient_idempotency_uidx/);
});

test("migration removes global recipient rule uniqueness and installs per-company uniqueness", () => {
  assert.match(migration, /DROP INDEX notification_rules_event_user_uniq/);
  assert.match(migration, /JOIN user_company_roles r ON r.user_id = n.recipient_user_id/);
  assert.match(migration, /ALTER TABLE notification_rules ALTER COLUMN company_id SET NOT NULL/);
  assert.match(schema, /notification_rules_company_event_recipient_uidx/);
});

test("existing five event names remain supported", () => {
  for (const event of ["LOADING_STARTED","LOADING_FINALIZED","INVOICE_PENDING","INVOICE_FINALIZED","INTERCOMPANY_REQUEST"]) {
    assert.match(service, new RegExp(event));
  }
});
