import { describe, expect, it } from "vitest";
import { dispatchNotification, NOTIFICATION_EVENT_TYPES } from "../server/lib/notificationService";
import { withNotificationWorld } from "./helpers/notificationFixture";

describe("company-scoped notification foundation", () => {
  it("replaces only active-company rules and refuses foreign or inactive recipients atomically", () =>
    withNotificationWorld(async (w) => {
      const eventType = "ERP_VOUCHER_CREATED";
      const put = () => w.http.put("/api/notification-rules");
      expect((await put().send({ eventType, recipientUserIds: [w.userId, w.userId] })).status).toBe(200);
      w.identity.currentCompanyId = w.otherCompanyId;
      expect((await put().send({ eventType, recipientUserIds: [w.userId] })).status).toBe(200);
      expect((await put().send({ eventType, recipientUserIds: [w.otherUserId] })).status).toBe(400);
      expect((await w.http.get("/api/notification-rules")).body).toEqual([
        expect.objectContaining({ companyId: w.otherCompanyId, recipientUserId: w.userId }),
      ]);
      w.identity.currentCompanyId = w.companyId;
      await w.rows("UPDATE users SET active = false WHERE id = $1", [w.otherUserId]);
      expect((await put().send({ eventType, recipientUserIds: [w.otherUserId] })).status).toBe(400);
      expect((await w.http.get("/api/notification-rules")).body).toEqual([
        expect.objectContaining({ companyId: w.companyId, recipientUserId: w.userId }),
      ]);
      expect((await put().send({ eventType, recipientUserIds: [] })).status).toBe(200);
      expect(
        await w.rows("SELECT company_id FROM notification_rules WHERE event_type = $1 AND recipient_user_id = $2", [
          eventType,
          w.userId,
        ])
      ).toEqual([{ company_id: w.otherCompanyId }]);
    }));

  it("requires administrator permissions and validates events and company-local recipient discovery", () =>
    withNotificationWorld(async (w) => {
      w.identity.currentCompanyId = w.otherCompanyId;
      expect((await w.http.get("/api/notification-users")).body.map((row: { id: string }) => row.id)).toEqual([
        w.userId,
      ]);
      expect(
        (await w.http.put("/api/notification-rules").send({ eventType: "UNKNOWN", recipientUserIds: [] })).status
      ).toBe(400);
      w.identity.currentRole = "Accountant";
      expect(
        (await w.http.put("/api/notification-rules").send({ eventType: "LOADING_STARTED", recipientUserIds: [] }))
          .status
      ).toBe(403);
      expect((await w.http.get("/api/notification-users")).status).toBe(403);
      w.identity.userId = undefined;
      expect((await w.http.get("/api/notifications")).status).toBe(401);
    }));

  it("mark-one and mark-all cannot read another company's or recipient's alerts", () =>
    withNotificationWorld(async (w) => {
      const own = await w.notification();
      const foreignCompany = await w.notification({ companyId: w.otherCompanyId });
      const foreignRecipient = await w.notification({ userId: w.otherUserId });
      for (const id of [foreignCompany, foreignRecipient, own]) {
        expect((await w.http.post(`/api/notifications/${id}/read`).send({})).status).toBe(200);
      }
      const second = await w.notification();
      expect((await w.http.post("/api/notifications/read-all").send({})).status).toBe(200);
      expect(
        await w.rows("SELECT id, is_read FROM notifications WHERE id = ANY($1) ORDER BY id", [
          [own, foreignCompany, foreignRecipient, second],
        ])
      ).toEqual([
        { id: own, is_read: true },
        { id: foreignCompany, is_read: false },
        { id: foreignRecipient, is_read: false },
        { id: second, is_read: true },
      ]);
    }));

  it("deduplicates stable event identity per recipient and company", () =>
    withNotificationWorld(async (w) => {
      await w.rows(
        "INSERT INTO notification_rules (company_id, event_type, recipient_user_id) VALUES ($1, 'ERP_VOUCHER_CREATED', $3), ($2, 'ERP_VOUCHER_CREATED', $3)",
        [w.companyId, w.otherCompanyId, w.userId]
      );
      const event = {
        eventType: NOTIFICATION_EVENT_TYPES.ERP_VOUCHER_CREATED,
        companyId: w.companyId,
        title: "Created",
        message: "Created",
        entityType: "voucher",
        entityId: 42,
        idempotencyKey: "voucher:42",
      };
      await dispatchNotification(event);
      await dispatchNotification(event);
      await dispatchNotification({ ...event, companyId: w.otherCompanyId });
      expect(
        await w.rows(
          "SELECT company_id, count(*)::int AS count FROM notifications WHERE recipient_user_id = $1 GROUP BY company_id ORDER BY company_id",
          [w.userId]
        )
      ).toEqual([
        { company_id: w.companyId, count: 1 },
        { company_id: w.otherCompanyId, count: 1 },
      ]);
    }));

  it("rechecks membership and activity and suppresses short-window duplicate edits", () =>
    withNotificationWorld(async (w) => {
      await w.rows(
        "INSERT INTO notification_rules (company_id, event_type, recipient_user_id) VALUES ($1, 'LOADING_STARTED', $2), ($1, 'LOADING_STARTED', $3)",
        [w.companyId, w.userId, w.otherUserId]
      );
      await w.rows("DELETE FROM user_company_roles WHERE company_id = $1 AND user_id = $2", [
        w.companyId,
        w.otherUserId,
      ]);
      const event = {
        eventType: NOTIFICATION_EVENT_TYPES.LOADING_STARTED,
        companyId: w.companyId,
        title: "Loading",
        message: "Loading",
        entityType: "customer_order",
        entityId: 42,
      };
      await dispatchNotification(event);
      await dispatchNotification(event);
      expect(await w.rows("SELECT recipient_user_id FROM notifications WHERE company_id = $1", [w.companyId])).toEqual([
        { recipient_user_id: w.userId },
      ]);
      await w.rows("UPDATE users SET active = false WHERE id = $1", [w.userId]);
      await dispatchNotification({ ...event, entityId: 43 });
      expect(
        await w.rows("SELECT count(*)::int AS count FROM notifications WHERE company_id = $1", [w.companyId])
      ).toEqual([{ count: 1 }]);
    }));

  it("retains the five established event names", () => {
    expect(Object.values(NOTIFICATION_EVENT_TYPES)).toEqual(
      expect.arrayContaining([
        "LOADING_STARTED",
        "LOADING_FINALIZED",
        "INVOICE_PENDING",
        "INVOICE_FINALIZED",
        "INTERCOMPANY_REQUEST",
      ])
    );
  });
});
