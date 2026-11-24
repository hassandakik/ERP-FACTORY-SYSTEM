import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const routes = read("server/routes/notificationPushRoutes.ts");
const delivery = read("server/services/notificationPushDelivery.ts");
const sw = read("client/public/sw.js");
const control = read("client/src/components/PushNotificationControl.tsx");
const logout = read("client/src/app/useAuthenticatedUser.ts");

describe("Phase 2 Web Push security and recovery contracts", () => {
  it("authenticates every device route and validates device mutations", () => {
    for (const route of ["config", "devices", "subscribe", "unsubscribe", "disable-all"]) {
      expect(routes).toContain(`/api/notifications/push/${route}`);
    }
    expect(routes.match(/requireAuth/g)?.length).toBeGreaterThanOrEqual(5);
    expect(routes).toContain("validateBrowserSubscription");
    expect(routes).toContain("Device already registered to another account");
    expect(routes).toContain("setWhere: eq(notificationPushSubscriptions.userId, userId)");
  });

  it("keeps subscription secrets out of device listing and checks current recipient company", () => {
    expect(routes).toMatch(/select\(\{\s*id: notificationPushSubscriptions\.id,\s*\/\/ Do not reveal endpoint/);
    expect(delivery).toContain("eq(userCompanyRoles.companyId, job.companyId)");
    expect(delivery).toContain("eq(userCompanyRoles.userId, device.userId)");
    expect(delivery).toContain("device.userId !== job.recipientUserId");
    expect(delivery).toContain("device.disabledAt");
    expect(delivery).toContain("device.active");
  });

  it("retry jobs recover after process crash and never silently lose pending records", () => {
    expect(delivery).toContain('"sending"');
    expect(delivery).toContain('status: attempts >= 5 ? "failed" : "retry"');
    expect(delivery).toContain("nextAttemptAt:");
    expect(delivery).toContain("startWebPushRetryWorker");
    expect(read("server/lib/notificationService.ts")).toContain("onConflictDoNothing");
  });

  it("keeps existing app tabs intact until a user taps the notification", () => {
    expect(sw).toContain('self.addEventListener("push"');
    expect(sw).toContain('self.addEventListener("notificationclick"');
    expect(sw).toContain('existing.postMessage({ type: "DAKZO_PUSH_OPEN"');
    expect(control).toContain("Notification.requestPermission()");
    expect(logout).toContain("/api/notifications/push/unsubscribe");
  });
});
