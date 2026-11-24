import { describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import type { QueryConfig, QueryResult } from "pg";
import { processPendingWebPush } from "../server/services/notificationPushDelivery";
import { withNotificationWorld, configureTestPush, queueTestPush } from "./helpers/notificationFixture";

describe("Web Push subscriptions and retry delivery", () => {
  it("authenticates device routes and validates untrusted subscription requests", () =>
    withNotificationWorld(async (w) => {
      expect((await w.http.post("/api/notifications/push/subscribe").send({})).status).toBe(400);
      const valid = configureTestPush();
      expect(
        (
          await w.http
            .post("/api/notifications/push/subscribe")
            .send({ ...valid, endpoint: "https://127.0.0.1/private" })
        ).status
      ).toBe(400);
      expect((await w.http.post("/api/notifications/push/subscribe").send(valid)).status).toBe(200);
      w.identity.userId = undefined;
      for (const path of ["config", "devices", "preferences"]) {
        expect((await w.http.get(`/api/notifications/push/${path}`)).status).toBe(401);
      }
      for (const path of ["subscribe", "unsubscribe", "disable-all"]) {
        expect((await w.http.post(`/api/notifications/push/${path}`).send(valid)).status).toBe(401);
      }
    }));

  it("never transfers endpoint ownership or exposes subscription secrets", () =>
    withNotificationWorld(async (w) => {
      const data = configureTestPush();
      expect((await w.http.post("/api/notifications/push/subscribe").send(data)).status).toBe(200);
      const listing = await w.http.get("/api/notifications/push/devices");
      expect(listing.body).toHaveLength(1);
      expect(listing.body[0].endpointHash).toBe(createHash("sha256").update(data.endpoint).digest("hex"));
      for (const key of ["endpoint", "p256dh", "auth"]) expect(listing.body[0]).not.toHaveProperty(key);
      w.identity.userId = w.otherUserId;
      expect((await w.http.post("/api/notifications/push/subscribe").send(data)).status).toBe(409);
      expect((await w.http.get("/api/notifications/push/devices")).body).toEqual([]);
      expect((await w.http.post("/api/notifications/push/unsubscribe").send({ endpoint: data.endpoint })).status).toBe(
        200
      );
      const [device] = await w.rows(
        "SELECT user_id, disabled_at FROM notification_push_subscriptions WHERE endpoint = $1",
        [data.endpoint]
      );
      expect(device).toEqual({ user_id: w.userId, disabled_at: null });
      w.identity.userId = w.userId;
      expect((await w.http.post("/api/notifications/push/disable-all").send({})).status).toBe(200);
      expect((await w.http.get("/api/notifications/push/devices")).body).toEqual([]);
    }));

  it("rejects stale account requests before reading or changing the current account's devices and preferences", () =>
    withNotificationWorld(async (w) => {
      const subscription = configureTestPush();
      w.identity.userId = w.otherUserId;
      expect((await w.http.post("/api/notifications/push/subscribe").send(subscription)).status).toBe(200);
      const expectedHeader = "X-Expected-Push-User-Id";
      for (const path of ["config", "devices", "preferences"]) {
        const response = await w.http.get(`/api/notifications/push/${path}`).set(expectedHeader, w.userId);
        expect(response.status).toBe(409);
        expect(response.body.code).toBe("PUSH_ACCOUNT_CHANGED");
      }
      const posts = [
        ["subscribe", { ...subscription, endpoint: `${subscription.endpoint}-new` }],
        ["unsubscribe", { endpoint: subscription.endpoint }],
        ["disable-all", {}],
      ] as const;
      for (const [path, body] of posts) {
        const response = await w.http.post(`/api/notifications/push/${path}`).set(expectedHeader, w.userId).send(body);
        expect(response.status).toBe(409);
        expect(response.body.code).toBe("PUSH_ACCOUNT_CHANGED");
      }
      const preferences = { muteAll: true, muteErp: false, muteFactory: false };
      const rejectedPreference = await w.http
        .put("/api/notifications/push/preferences")
        .set(expectedHeader, w.userId)
        .send(preferences);
      expect(rejectedPreference.status).toBe(409);
      expect(rejectedPreference.body.code).toBe("PUSH_ACCOUNT_CHANGED");
      expect(
        await w.rows("SELECT user_id, endpoint, disabled_at FROM notification_push_subscriptions WHERE user_id = $1", [
          w.otherUserId,
        ])
      ).toEqual([{ user_id: w.otherUserId, endpoint: subscription.endpoint, disabled_at: null }]);
      expect(
        await w.rows("SELECT user_id FROM notification_push_preferences WHERE user_id = $1 AND company_id = $2", [
          w.otherUserId,
          w.companyId,
        ])
      ).toEqual([]);
      expect(
        (await w.http.get("/api/notifications/push/devices").set(expectedHeader, w.otherUserId)).body
      ).toHaveLength(1);
      expect(
        (await w.http.put("/api/notifications/push/preferences").set(expectedHeader, w.otherUserId).send(preferences))
          .status
      ).toBe(200);
    }));

  it("reclaims a stale sending job and records successful encrypted delivery", () =>
    withNotificationWorld(async (w) => {
      const { jobId, deviceId } = await queueTestPush(w);
      await w.rows(
        "UPDATE notification_push_deliveries SET status = 'sending', attempts = 1, next_attempt_at = NOW() - INTERVAL '5 minutes' WHERE id = $1",
        [jobId]
      );
      const provider = vi.fn(async () => ({ status: 201 }));
      vi.stubGlobal("fetch", provider);
      await processPendingWebPush();
      expect(
        await w.rows(
          "SELECT status, attempts, delivered_at IS NOT NULL AS delivered FROM notification_push_deliveries WHERE id = $1",
          [jobId]
        )
      ).toEqual([{ status: "sent", attempts: 2, delivered: true }]);
      expect(
        await w.rows(
          "SELECT last_success_at IS NOT NULL AS delivered FROM notification_push_subscriptions WHERE id = $1",
          [deviceId]
        )
      ).toEqual([{ delivered: true }]);
      expect(provider).toHaveBeenCalledOnce();
      await processPendingWebPush();
      expect(provider).toHaveBeenCalledOnce();
    }));

  it("backs off transient failures and stops retrying after five attempts", () =>
    withNotificationWorld(async (w) => {
      const { jobId } = await queueTestPush(w);
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => ({ status: 503 }))
      );
      await processPendingWebPush();
      expect(
        await w.rows(
          "SELECT status, attempts, next_attempt_at > NOW() AS deferred FROM notification_push_deliveries WHERE id = $1",
          [jobId]
        )
      ).toEqual([{ status: "retry", attempts: 1, deferred: true }]);
      await w.rows(
        "UPDATE notification_push_deliveries SET attempts = 4, next_attempt_at = NOW() - INTERVAL '1 minute' WHERE id = $1",
        [jobId]
      );
      await processPendingWebPush();
      expect(await w.rows("SELECT status, attempts FROM notification_push_deliveries WHERE id = $1", [jobId])).toEqual([
        { status: "failed", attempts: 5 },
      ]);
    }));

  it("does not send a sixth time after the final worker lease expires", () =>
    withNotificationWorld(async (w) => {
      const { jobId } = await queueTestPush(w);
      await w.rows(
        "UPDATE notification_push_deliveries SET status = 'sending', attempts = 5, next_attempt_at = NOW() - INTERVAL '5 minutes' WHERE id = $1",
        [jobId]
      );
      const provider = vi.fn(async () => ({ status: 201 }));
      vi.stubGlobal("fetch", provider);
      await processPendingWebPush();
      expect(provider).not.toHaveBeenCalled();
      expect(await w.rows("SELECT status, attempts FROM notification_push_deliveries WHERE id = $1", [jobId])).toEqual([
        { status: "failed", attempts: 5 },
      ]);
    }));

  it("retires expired provider endpoints", () =>
    withNotificationWorld(async (w) => {
      const { jobId, deviceId } = await queueTestPush(w);
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => ({ status: 410 }))
      );
      await processPendingWebPush();
      expect(await w.rows("SELECT status FROM notification_push_deliveries WHERE id = $1", [jobId])).toEqual([
        { status: "expired" },
      ]);
      expect(
        await w.rows("SELECT disabled_at IS NOT NULL AS disabled FROM notification_push_subscriptions WHERE id = $1", [
          deviceId,
        ])
      ).toEqual([{ disabled: true }]);
    }));

  it("claims the current retry count when another worker advances it after selection", () =>
    withNotificationWorld(async (w) => {
      const { jobId } = await queueTestPush(w);
      const query = w.client.query.bind(w.client) as (
        text: string | QueryConfig,
        values?: unknown[]
      ) => Promise<QueryResult>;
      let advanced = false;
      const intercept = vi.spyOn(w.client, "query").mockImplementation(((
        input: string | QueryConfig,
        values?: unknown[]
      ) => {
        const text = typeof input === "string" ? input : input.text;
        const result = query(input, values);
        if (!advanced && /^select/i.test(text) && text.includes('"notification_push_deliveries"')) {
          advanced = true;
          return result.then(async (selected) => {
            await query("UPDATE notification_push_deliveries SET attempts = 4 WHERE id = $1", [jobId]);
            return selected;
          });
        }
        return result;
      }) as typeof w.client.query);
      try {
        vi.stubGlobal(
          "fetch",
          vi.fn(async () => ({ status: 503 }))
        );
        await processPendingWebPush();
        expect(advanced).toBe(true);
        expect(
          await w.rows("SELECT status, attempts FROM notification_push_deliveries WHERE id = $1", [jobId])
        ).toEqual([{ status: "failed", attempts: 5 }]);
      } finally {
        intercept.mockRestore();
      }
    }));

  it("does not let an expired worker overwrite a newer successful claim", () =>
    withNotificationWorld(async (w) => {
      const { jobId } = await queueTestPush(w);
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => {
          await w.rows("UPDATE notification_push_deliveries SET attempts = 2, status = 'sent' WHERE id = $1", [jobId]);
          return { status: 503 };
        })
      );
      await processPendingWebPush();
      expect(await w.rows("SELECT status, attempts FROM notification_push_deliveries WHERE id = $1", [jobId])).toEqual([
        { status: "sent", attempts: 2 },
      ]);
    }));
});
