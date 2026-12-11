import express from "express";
import session from "express-session";
import request from "supertest";
import { createECDH, randomUUID } from "node:crypto";
import type { PoolClient, QueryResultRow } from "pg";
import { vi } from "vitest";
import { registerNotificationRoutes } from "../../server/routes/notification/notificationRoutes";
import { withRolledBackPool } from "./routedPoolClient";

export interface NotificationWorld {
  client: PoolClient;
  companyId: number;
  otherCompanyId: number;
  userId: string;
  otherUserId: string;
  identity: { userId?: string; currentCompanyId?: number; currentRole?: string };
  http: ReturnType<typeof request>;
  rows: <T extends QueryResultRow = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<T[]>;
  notification: (input?: {
    companyId?: number;
    userId?: string;
    eventType?: string;
    read?: boolean;
  }) => Promise<number>;
}

/** Actual routes and PostgreSQL; only the logged-in session comes from the fixture. */
export async function withNotificationWorld(work: (world: NotificationWorld) => Promise<void>): Promise<void> {
  // Route registration must not start a provider worker in the test process.
  vi.stubEnv("WEB_PUSH_VAPID_PUBLIC_KEY", "");
  vi.stubEnv("WEB_PUSH_VAPID_PRIVATE_KEY", "");
  vi.stubEnv("WEB_PUSH_VAPID_SUBJECT", "");
  try {
    await withRolledBackPool(async (client) => {
      const rows = async <T extends QueryResultRow = Record<string, unknown>>(sql: string, params: unknown[] = []) =>
        (await client.query<T>(sql, params)).rows;
      const tag = `NT${randomUUID().replaceAll("-", "").slice(0, 12)}`;
      const companyIds = await rows<{ id: number }>(
        "INSERT INTO companies (code, name) VALUES ($1::varchar, $1::text), ($2::varchar, $2::text) RETURNING id",
        [tag, `${tag}B`]
      );
      const [companyId, otherCompanyId] = companyIds.map((row) => row.id);
      const userIds = await rows<{ id: string }>(
        "INSERT INTO users (username, password) VALUES ($1, 'test-only'), ($2, 'test-only') RETURNING id",
        [tag, `${tag}B`]
      );
      const [userId, otherUserId] = userIds.map((row) => row.id);
      await rows(
        "INSERT INTO user_company_roles (user_id, company_id, role) VALUES ($1, $3, 'Admin'), ($1, $4, 'Admin'), ($2, $3, 'Admin')",
        [userId, otherUserId, companyId, otherCompanyId]
      );
      const identity: NotificationWorld["identity"] = { userId, currentCompanyId: companyId, currentRole: "Admin" };
      const app = express();
      app.use(express.json());
      // Identity is injected below; the HTTP fixture never needs to issue a browser session cookie.
      app.use(
        session({
          secret: "notification-test-session",
          resave: false,
          saveUninitialized: true,
          cookie: { secure: true },
        })
      );
      app.use((req, _res, next) => {
        Object.assign(req.session, identity);
        next();
      });
      registerNotificationRoutes(app);
      const notification: NotificationWorld["notification"] = async (input = {}) => {
        const [row] = await rows<{ id: number }>(
          "INSERT INTO notifications (company_id, recipient_user_id, event_type, title, message, is_read) VALUES ($1, $2, $3, 'Test alert', 'Private details', $4) RETURNING id",
          [
            input.companyId ?? companyId,
            input.userId ?? userId,
            input.eventType ?? "ERP_VOUCHER_CREATED",
            input.read ?? false,
          ]
        );
        return row.id;
      };
      await work({
        client,
        companyId,
        otherCompanyId,
        userId,
        otherUserId,
        identity,
        http: request(app),
        rows,
        notification,
      });
    });
  } finally {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  }
}

export function configureTestPush() {
  const vapid = createECDH("prime256v1");
  vapid.generateKeys();
  // OpenSSL may omit leading zero bytes; VAPID uses a fixed-width P-256 scalar.
  const scalar = vapid.getPrivateKey();
  const privateKey = Buffer.alloc(32);
  scalar.copy(privateKey, privateKey.length - scalar.length);
  vi.stubEnv("WEB_PUSH_VAPID_PUBLIC_KEY", vapid.getPublicKey().toString("base64url"));
  vi.stubEnv("WEB_PUSH_VAPID_PRIVATE_KEY", privateKey.toString("base64url"));
  vi.stubEnv("WEB_PUSH_VAPID_SUBJECT", "mailto:test@example.com");
  const receiver = createECDH("prime256v1");
  receiver.generateKeys();
  return {
    endpoint: `https://fcm.googleapis.com/fcm/send/${randomUUID()}`,
    keys: { p256dh: receiver.getPublicKey().toString("base64url"), auth: Buffer.alloc(16, 5).toString("base64url") },
  };
}

export async function queueTestPush(world: NotificationWorld, eventType = "ERP_VOUCHER_CREATED") {
  const subscription = configureTestPush();
  const [device] = await world.rows<{ id: number }>(
    "INSERT INTO notification_push_subscriptions (user_id, endpoint, p256dh, auth) VALUES ($1, $2, $3, $4) RETURNING id",
    [world.userId, subscription.endpoint, subscription.keys.p256dh, subscription.keys.auth]
  );
  const notificationId = await world.notification({ eventType });
  const [job] = await world.rows<{ id: number }>(
    "INSERT INTO notification_push_deliveries (notification_id, subscription_id) VALUES ($1, $2) RETURNING id",
    [notificationId, device.id]
  );
  return { jobId: job.id, deviceId: device.id, notificationId, subscription };
}
