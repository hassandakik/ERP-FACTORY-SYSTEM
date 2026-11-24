import { it, expect } from "vitest";
import { readFileSync } from "node:fs";

const load = (path: string) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const routes = load("server/routes/notificationRoutes.ts");
const service = load("server/lib/notificationService.ts");
const schema = load("shared/schema/erp/alerts-notifications.ts");
const migration = load("migrations/0016_notification_foundation.sql");

it("notification rules are scoped by active company on reads, writes and delivery", () => {
  expect(routes).toMatch(/eq\(notificationRules\.companyId, companyId\)/);
  expect(service).toMatch(/eq\(notificationRules\.companyId, opts\.companyId\)/);
  expect(routes).toMatch(/eq\(userCompanyRoles\.companyId, companyId\)/);
  expect(service).toMatch(/eq\(userCompanyRoles\.companyId, opts\.companyId\)/);
});

it("notification read actions cannot mutate records belonging to other companies", () => {
  expect(routes).toMatch(
    /eq\(notifications\.id, id\),\s*eq\(notifications\.recipientUserId, userId\),\s*eq\(notifications\.companyId, companyId\)/
  );
  expect(routes).toMatch(/if \(!userId \|\| !companyId/);
});

it("rule replacement is transactional and concurrent replacements serialize", () => {
  expect(routes).toMatch(/db\.transaction\(async \(tx\)/);
  expect(routes).toMatch(/pg_advisory_xact_lock/);
  expect(routes).toMatch(/Recipient is not an active member of this company/);
});

it("delivery protects retry identity and serializes deduplication", () => {
  expect(service).toMatch(/pg_advisory_xact_lock/);
  expect(service).toMatch(/idempotencyKey\?: string/);
  expect(service).toMatch(/onConflictDoNothing\(\)/);
  expect(migration).toMatch(/CREATE UNIQUE INDEX notifications_company_recipient_idempotency_uidx/);
});

it("migration removes global recipient rule uniqueness and installs per-company uniqueness", () => {
  expect(migration).toMatch(/DROP INDEX notification_rules_event_user_uniq/);
  expect(migration).toMatch(/JOIN user_company_roles r ON r.user_id = n.recipient_user_id/);
  expect(migration).toMatch(/ALTER TABLE notification_rules ALTER COLUMN company_id SET NOT NULL/);
  expect(schema).toMatch(/notification_rules_company_event_recipient_uidx/);
});

it("existing five event names remain supported", () => {
  for (const event of [
    "LOADING_STARTED",
    "LOADING_FINALIZED",
    "INVOICE_PENDING",
    "INVOICE_FINALIZED",
    "INTERCOMPANY_REQUEST",
  ]) {
    expect(service).toMatch(new RegExp(event));
  }
});
