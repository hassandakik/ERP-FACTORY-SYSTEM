import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { describe, expect, it, vi } from "vitest";
import { pool } from "../server/db";
import { dispatchNotification, NOTIFICATION_EVENT_TYPES } from "../server/lib/notificationService";
import { processPendingWebPush } from "../server/services/notificationPushDelivery";
import { configureTestPush, withNotificationWorld } from "./helpers/notificationFixture";

// Exercise the inbox and durable delivery writes without starting a provider worker.
vi.mock("../server/services/notificationPushDelivery", () => ({
  processPendingWebPush: vi.fn(async () => undefined),
  startWebPushRetryWorker: vi.fn(),
}));

async function withConcurrentRecipient(work: (holder: PoolClient, companyId: number, userId: string) => Promise<void>) {
  // The dispatchers use separate sessions, so they need a committed fixture.
  const holder = await pool.connect();
  try {
    const tag = `NT${randomUUID().replaceAll("-", "").slice(0, 12)}`;
    const fixture = await holder.query<{ company_id: number; user_id: string }>(
      `WITH company AS (INSERT INTO companies (code, name) VALUES ($1::varchar, $1::text) RETURNING id),
            recipient AS (INSERT INTO users (username, password) VALUES ($1, 'test-only') RETURNING id),
            membership AS (INSERT INTO user_company_roles (company_id, user_id, role)
                           SELECT company.id, recipient.id, 'Admin' FROM company, recipient),
            rule AS (INSERT INTO notification_rules (company_id, recipient_user_id, event_type)
                     SELECT company.id, recipient.id, 'LOADING_STARTED' FROM company, recipient)
       SELECT company.id AS company_id, recipient.id AS user_id FROM company, recipient`,
      [tag]
    );
    const { company_id: companyId, user_id: userId } = fixture.rows[0];
    try {
      await work(holder, companyId, userId);
    } finally {
      await holder.query(
        `WITH inbox AS (DELETE FROM notifications WHERE company_id = $1 AND recipient_user_id = $2),
              rules AS (DELETE FROM notification_rules WHERE company_id = $1 AND recipient_user_id = $2),
              membership AS (DELETE FROM user_company_roles WHERE company_id = $1 AND user_id = $2),
              recipient AS (DELETE FROM users WHERE id = $2)
         DELETE FROM companies WHERE id = $1`,
        [companyId, userId]
      );
    }
  } finally {
    holder.release();
  }
}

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

  it("serializes concurrent unkeyed deliveries for the same recipient and entity", () =>
    withConcurrentRecipient(async (holder, companyId, userId) => {
      const event = {
        companyId,
        eventType: NOTIFICATION_EVENT_TYPES.LOADING_STARTED,
        entityType: "customer_order",
        entityId: 42,
        title: "Loading",
        message: "Loading",
      };
      const identity = [companyId, userId, event.eventType, event.entityType, event.entityId, ""].join(":");
      await holder.query("SELECT pg_advisory_lock(hashtextextended($1, 0))", [identity]);
      const dispatches = Promise.all([dispatchNotification(event), dispatchNotification(event)]);
      try {
        // Both real dispatcher transactions must be waiting on this session's exact key.
        await vi.waitFor(
          async () => {
            const waiters = await holder.query<{ count: number }>(
              `SELECT count(DISTINCT waiting.pid)::int AS count
             FROM pg_locks held JOIN pg_locks waiting USING (locktype, database, classid, objid, objsubid)
             WHERE held.locktype = 'advisory' AND held.pid = pg_backend_pid() AND held.granted AND NOT waiting.granted`
            );
            expect(waiters.rows[0].count).toBe(2);
          },
          { timeout: 5000 }
        );
      } finally {
        await holder.query("SELECT pg_advisory_unlock(hashtextextended($1, 0))", [identity]);
        await dispatches;
      }
      const inbox = await holder.query(
        "SELECT entity_id, idempotency_key FROM notifications WHERE company_id = $1 AND recipient_user_id = $2",
        [companyId, userId]
      );
      expect(inbox.rows).toEqual([{ entity_id: event.entityId, idempotency_key: null }]);
    }));

  it("rolls back the inbox write on outbox insertion failure and permits a retry", () =>
    withNotificationWorld(async (w) => {
      const device = configureTestPush();
      await w.rows(
        "INSERT INTO notification_push_subscriptions (user_id, endpoint, p256dh, auth) VALUES ($1, $2, $3, $4)",
        [w.userId, device.endpoint, device.keys.p256dh, device.keys.auth]
      );
      const event = {
        companyId: w.companyId,
        eventType: NOTIFICATION_EVENT_TYPES.ERP_VOUCHER_CREATED,
        title: "Created",
        message: "Created",
        idempotencyKey: "outbox-failure-retry",
      };
      await w.rows("INSERT INTO notification_rules (company_id, event_type, recipient_user_id) VALUES ($1, $2, $3)", [
        w.companyId,
        event.eventType,
        w.userId,
      ]);
      // Only this fixture connection sees the shadow table. Sequence advancement
      // survives savepoint rollback and proves the INSERT reached its failing check.
      await w.rows("CREATE TEMP SEQUENCE notification_outbox_attempt");
      await w.rows(
        `CREATE TEMP TABLE notification_push_deliveries (
           LIKE public.notification_push_deliveries INCLUDING DEFAULTS,
           CHECK (nextval('pg_temp.notification_outbox_attempt') < 0)
         ) ON COMMIT DROP`
      );
      const wake = vi.mocked(processPendingWebPush);
      wake.mockClear();
      await dispatchNotification(event);
      expect(await w.rows("SELECT is_called FROM pg_temp.notification_outbox_attempt")).toEqual([{ is_called: true }]);
      expect(await w.rows("SELECT id FROM notifications WHERE company_id = $1", [w.companyId])).toEqual([]);
      expect(wake).not.toHaveBeenCalled();

      await w.rows("DROP TABLE pg_temp.notification_push_deliveries");
      await dispatchNotification(event);
      expect(
        await w.rows(
          `SELECT n.recipient_user_id, d.status FROM notifications n
         JOIN notification_push_deliveries d ON d.notification_id = n.id
         WHERE n.company_id = $1`,
          [w.companyId]
        )
      ).toEqual([{ recipient_user_id: w.userId, status: "pending" }]);
      expect(wake).toHaveBeenCalledOnce();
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
