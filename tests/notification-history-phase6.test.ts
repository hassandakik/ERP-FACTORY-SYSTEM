import { describe, expect, it } from "vitest";
import { notificationHistoryQuery } from "../server/lib/notificationHistoryQuery";
import { withNotificationWorld } from "./helpers/notificationFixture";

describe("notification history", () => {
  it("validates bounded cursors without accepting caller-supplied company scope", () => {
    expect(notificationHistoryQuery.parse({ unread: "true" })).toEqual({ unread: "true" });
    expect(notificationHistoryQuery.parse({ history: "true", beforeId: "42", limit: "31" })).toEqual({
      history: "true",
      beforeId: 42,
      limit: 31,
    });
    for (const query of [
      { limit: "0" },
      { limit: "101" },
      { limit: "-1" },
      { limit: "NaN" },
      { beforeId: "2147483648" },
      { beforeId: ["1", "2"] },
      { unread: "yes" },
      { type: "unknown" },
      { companyId: "12" },
    ]) {
      expect(notificationHistoryQuery.safeParse(query).success).toBe(false);
    }
  });

  it("keeps older pages stable after new inserts and scoped to active recipient and company", () =>
    withNotificationWorld(async (w) => {
      const older = await w.notification();
      const middle = await w.notification({ read: true });
      const newest = await w.notification();
      await w.notification({ companyId: w.otherCompanyId });
      await w.notification({ userId: w.otherUserId });
      const first = await w.http.get("/api/notifications?history=true&limit=2");
      expect(first.status).toBe(200);
      expect(first.body.map((row: { id: number }) => row.id)).toEqual([newest, middle]);
      await w.notification();
      const next = await w.http.get(`/api/notifications?history=true&limit=2&beforeId=${middle}`);
      expect(next.body.map((row: { id: number }) => row.id)).toEqual([older]);
      expect(next.body[0]).toMatchObject({ companyId: w.companyId, recipientUserId: w.userId });
      expect((await w.http.get(`/api/notifications?beforeId=${middle}`)).status).toBe(400);
    }));

  it("filters unread ERP and Factory events while history retains read records", () =>
    withNotificationWorld(async (w) => {
      const erp = await w.notification();
      const readErp = await w.notification({ read: true });
      const factory = await w.notification({ eventType: "FACTORY_DISPATCH_TRIP_CLOSED" });
      expect(
        (await w.http.get("/api/notifications?history=true&type=erp&unread=true")).body.map(
          (row: { id: number }) => row.id
        )
      ).toEqual([erp]);
      expect(
        (await w.http.get("/api/notifications?history=true&type=erp")).body.map((row: { id: number }) => row.id)
      ).toEqual([readErp, erp]);
      expect((await w.http.get("/api/notifications?type=factory")).body.map((row: { id: number }) => row.id)).toEqual([
        factory,
      ]);
      expect((await w.http.get("/api/notifications/unread-count")).body).toEqual({ count: 2 });
    }));

  it("rejects malformed list requests at the HTTP boundary", () =>
    withNotificationWorld(async (w) => {
      for (const query of ["limit=101", "limit=0", "beforeId=abc", "type=unknown"]) {
        expect((await w.http.get(`/api/notifications?${query}`)).status).toBe(400);
      }
      expect((await w.http.get(`/api/notifications?companyId=${w.otherCompanyId}`)).status).toBe(403);
    }));
});
