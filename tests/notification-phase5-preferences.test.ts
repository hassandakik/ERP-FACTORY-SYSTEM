import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { DEFAULT_PUSH_MUTE_PREFERENCES, isWebPushMuted } from "../server/services/notificationPushPolicy";

const read = (path: string) => readFileSync(new URL("../" + path, import.meta.url), "utf8");

describe("Phase 5 company-specific Web Push preferences", () => {
  it("keeps existing users opted in by default", () => {
    for (const event of ["ERP_VOUCHER_POSTED", "FACTORY_BALES_FINALIZED", "INVOICE_PENDING"]) {
      expect(isWebPushMuted(event, null)).toBe(false);
      expect(isWebPushMuted(event, DEFAULT_PUSH_MUTE_PREFERENCES)).toBe(false);
    }
  });
  it("handles ERP, Factory and all-event mutes independently", () => {
    const p = { muteAll: false, muteErp: true, muteFactory: false };
    expect(isWebPushMuted("ERP_VOUCHER_CREATED", p)).toBe(true);
    expect(isWebPushMuted("FACTORY_BALES_FINALIZED", p)).toBe(false);
    expect(isWebPushMuted("INTERCOMPANY_REQUEST", p)).toBe(false);
    expect(isWebPushMuted("FACTORY_DISPATCH_TRIP_POSTED", { ...p, muteErp: false, muteFactory: true })).toBe(true);
    expect(isWebPushMuted("INVOICE_PENDING", { ...p, muteAll: true })).toBe(true);
  });
  it("authenticates and company-scopes preference reads and writes", () => {
    const routes = read("server/routes/notificationPushRoutes.ts");
    expect(routes).toContain("req.session.userId");
    expect(routes).toContain("req.session.currentCompanyId");
    expect(routes).toContain("eq(userCompanyRoles.companyId, companyId)");
    expect(routes).toContain("eq(userCompanyRoles.userId, userId)");
    expect(routes).toContain("eq(notificationPushPreferences.companyId, companyId)");
    expect(routes).toContain("eq(notificationPushPreferences.userId, userId)");
    expect(routes).toContain("validateRequest(pushPreferencesInput)");
    expect(routes).toContain("onConflictDoUpdate");
    expect(routes).toContain("z.strictObject");
  });
  it("honors mutes before sending previously queued Web Push jobs", () => {
    const worker = read("server/services/notificationPushDelivery.ts");
    expect(worker).toContain("isWebPushMuted(job.eventType, preferences)");
    expect(worker).toContain('status: "cancelled"');
    expect(worker).toContain("eq(notificationPushPreferences.companyId, job.companyId)");
    expect(worker).toContain("eq(notificationPushPreferences.userId, device.userId)");
    expect(worker).toContain("eq(notificationPushSubscriptions.id, job.subscriptionId)");
    expect(worker).toContain("device.disabledAt");
    expect(worker).toContain("device.active");
  });
  it("keeps the in-app inbox and has an additive migration and UI", () => {
    expect(read("migrations/0018_notification_push_preferences.sql")).toContain("PRIMARY KEY (user_id, company_id)");
    expect(read("shared/schema/erp/notification-push-preferences.ts")).toContain("primaryKey({");
    expect(read("client/src/components/NotificationPushPreferencesControl.tsx")).toContain("companyQueryKey");
    expect(read("server/lib/notificationService.ts")).toContain(".insert(notifications)");
  });
});
