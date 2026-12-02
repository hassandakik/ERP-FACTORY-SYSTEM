import { describe, expect, it, vi } from "vitest";
import { DEFAULT_PUSH_MUTE_PREFERENCES, isWebPushMuted } from "../server/services/notificationPushPolicy";
import { processPendingWebPush } from "../server/services/notificationPushDelivery";
import { withNotificationWorld, queueTestPush } from "./helpers/notificationFixture";

describe("personal push preferences and send-time authorization", () => {
  it("preserves default delivery and independently applies category and global mutes", () => {
    for (const event of ["ERP_VOUCHER_POSTED", "FACTORY_BALES_FINALIZED", "INVOICE_PENDING"]) {
      expect(isWebPushMuted(event, null)).toBe(false);
      expect(isWebPushMuted(event, DEFAULT_PUSH_MUTE_PREFERENCES)).toBe(false);
      expect(isWebPushMuted(event, { muteAll: true, muteErp: false, muteFactory: false })).toBe(true);
    }
    const p = { muteAll: false, muteErp: true, muteFactory: false };
    expect(isWebPushMuted("ERP_VOUCHER_CREATED", p)).toBe(true);
    expect(isWebPushMuted("FACTORY_BALES_FINALIZED", p)).toBe(false);
    expect(isWebPushMuted("INTERCOMPANY_REQUEST", p)).toBe(false);
    expect(isWebPushMuted("FACTORY_DISPATCH_TRIP_POSTED", { ...p, muteErp: false, muteFactory: true })).toBe(true);
  });

  it("persists one personal preference row per company and leaves inbox and recipient rules intact", () =>
    withNotificationWorld(async (w) => {
      const notificationId = await w.notification();
      const path = "/api/notifications/push/preferences";
      const preferences = { muteAll: false, muteErp: true, muteFactory: false };
      expect((await w.http.get(path)).body).toEqual(DEFAULT_PUSH_MUTE_PREFERENCES);
      expect((await w.http.put(path).send(preferences)).body).toEqual(preferences);
      expect((await w.http.put(path).send({ ...preferences, muteFactory: true })).status).toBe(200);
      expect(
        await w.rows(
          "SELECT count(*)::int AS count FROM notification_push_preferences WHERE user_id = $1 AND company_id = $2",
          [w.userId, w.companyId]
        )
      ).toEqual([{ count: 1 }]);
      w.identity.currentCompanyId = w.otherCompanyId;
      expect((await w.http.get(path)).body).toEqual(DEFAULT_PUSH_MUTE_PREFERENCES);
      w.identity.currentCompanyId = w.companyId;
      w.identity.userId = w.otherUserId;
      expect((await w.http.get(path)).body).toEqual(DEFAULT_PUSH_MUTE_PREFERENCES);
      expect(await w.rows("SELECT is_read FROM notifications WHERE id = $1", [notificationId])).toEqual([
        { is_read: false },
      ]);
    }));

  it("rejects spoofed IDs, nonboolean preferences and revoked company membership", () =>
    withNotificationWorld(async (w) => {
      const path = "/api/notifications/push/preferences";
      for (const input of [
        { muteAll: true },
        { ...DEFAULT_PUSH_MUTE_PREFERENCES, userId: w.otherUserId },
        { ...DEFAULT_PUSH_MUTE_PREFERENCES, companyId: w.otherCompanyId },
        { ...DEFAULT_PUSH_MUTE_PREFERENCES, muteAll: "true" },
      ]) {
        expect((await w.http.put(path).send(input)).status).toBe("companyId" in input ? 403 : 400);
      }
      await w.rows("DELETE FROM user_company_roles WHERE user_id = $1 AND company_id = $2", [w.userId, w.companyId]);
      expect((await w.http.get(path)).status).toBe(403);
      expect((await w.http.put(path).send(DEFAULT_PUSH_MUTE_PREFERENCES)).status).toBe(403);
      expect(
        await w.rows("SELECT count(*)::int AS count FROM notification_push_preferences WHERE user_id = $1", [w.userId])
      ).toEqual([{ count: 0 }]);
    }));

  it.each(["mute", "membership", "inactive", "revoked", "wrong-recipient"])(
    "cancels queued delivery after %s changes without deleting its inbox alert",
    (reason) =>
      withNotificationWorld(async (w) => {
        const { jobId, deviceId, notificationId } = await queueTestPush(w);
        const provider = vi.fn(async () => ({ status: 201 }));
        vi.stubGlobal("fetch", provider);
        if (reason === "mute")
          await w.rows(
            "INSERT INTO notification_push_preferences (user_id, company_id, mute_erp) VALUES ($1, $2, true)",
            [w.userId, w.companyId]
          );
        if (reason === "membership")
          await w.rows("DELETE FROM user_company_roles WHERE user_id = $1 AND company_id = $2", [
            w.userId,
            w.companyId,
          ]);
        if (reason === "inactive") await w.rows("UPDATE users SET active = false WHERE id = $1", [w.userId]);
        if (reason === "revoked")
          await w.rows("UPDATE notification_push_subscriptions SET disabled_at = NOW() WHERE id = $1", [deviceId]);
        if (reason === "wrong-recipient")
          await w.rows("UPDATE notification_push_subscriptions SET user_id = $1 WHERE id = $2", [
            w.otherUserId,
            deviceId,
          ]);
        await processPendingWebPush();
        expect(provider).not.toHaveBeenCalled();
        expect(await w.rows("SELECT status FROM notification_push_deliveries WHERE id = $1", [jobId])).toEqual([
          { status: "cancelled" },
        ]);
        expect(await w.rows("SELECT is_read FROM notifications WHERE id = $1", [notificationId])).toEqual([
          { is_read: false },
        ]);
      })
  );
});
