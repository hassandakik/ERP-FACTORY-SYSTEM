import type { Express } from "express";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { requireAuth } from "../auth";
import { notificationPushSubscriptions } from "@shared/schema";
import { webPushPublicKey, isWebPushConfigured, validateBrowserSubscription } from "../services/webPushTransport";
import { startWebPushRetryWorker } from "../services/notificationPushDelivery";
import { validateRequest, emptyQuery, emptyBody, type RequestSchemas } from "../lib/validateRequest";

const subscribeInput = {
  query: emptyQuery,
  body: z.strictObject({
    endpoint: z.string().max(2048),
    keys: z.strictObject({
      p256dh: z.string().min(1).max(256),
      auth: z.string().min(1).max(128),
    }),
  }),
} satisfies RequestSchemas;

const unsubscribeInput = {
  query: emptyQuery,
  body: z.strictObject({ endpoint: z.string().max(2048) }),
} satisfies RequestSchemas;

const emptyInput = { query: emptyQuery, body: emptyBody } satisfies RequestSchemas;

export function registerPushSubscriptionRoutes(app: Express): void {
  // This worker is disabled unless the environment has a valid public key.
  startWebPushRetryWorker();

  app.get("/api/notifications/push/config", requireAuth, async (_req, res) => {
    const publicKey = webPushPublicKey();
    res.setHeader("Cache-Control", "private, no-store");
    return res.json({ enabled: isWebPushConfigured(), publicKey });
  });

  app.get("/api/notifications/push/devices", requireAuth, validateRequest(emptyInput), async (req, res) => {
    const userId = req.session.userId;
    if (!userId) return res.status(401).json({ message: "Unauthorized" });
    const records = await db
      .select({
        id: notificationPushSubscriptions.id,
        // Do not reveal endpoint or subscription secrets in device listing.
        userAgent: notificationPushSubscriptions.userAgent,
        createdAt: notificationPushSubscriptions.createdAt,
        lastSuccessAt: notificationPushSubscriptions.lastSuccessAt,
      })
      .from(notificationPushSubscriptions)
      .where(and(eq(notificationPushSubscriptions.userId, userId), isNull(notificationPushSubscriptions.disabledAt)));
    return res.json(records);
  });

  app.post("/api/notifications/push/subscribe", requireAuth, validateRequest(subscribeInput), async (req, res) => {
    const userId = req.session.userId;
    if (!userId) return res.status(401).json({ message: "Unauthorized" });
    if (!isWebPushConfigured()) return res.status(503).json({ message: "Web Push is not configured" });
    const data = req.body as z.infer<typeof subscribeInput.body>;
    if (
      !validateBrowserSubscription({
        endpoint: data.endpoint,
        p256dh: data.keys.p256dh,
        auth: data.keys.auth,
      })
    )
      return res.status(400).json({ message: "Invalid browser push subscription" });
    const existing = await db
      .select({ userId: notificationPushSubscriptions.userId })
      .from(notificationPushSubscriptions)
      .where(eq(notificationPushSubscriptions.endpoint, data.endpoint))
      .limit(1);
    // Never silently transfer an existing endpoint between user accounts.
    if (existing.length && existing[0].userId !== userId) {
      return res.status(409).json({ message: "Device already registered to another account" });
    }
    const saved = await db
      .insert(notificationPushSubscriptions)
      .values({
        userId,
        endpoint: data.endpoint,
        p256dh: data.keys.p256dh,
        auth: data.keys.auth,
        userAgent: (req.headers["user-agent"] || "").slice(0, 250),
      })
      .onConflictDoUpdate({
        target: notificationPushSubscriptions.endpoint,
        set: {
          p256dh: data.keys.p256dh,
          auth: data.keys.auth,
          userAgent: (req.headers["user-agent"] || "").slice(0, 250),
          updatedAt: new Date(),
          disabledAt: null,
        },
        setWhere: eq(notificationPushSubscriptions.userId, userId),
      })
      .returning({ id: notificationPushSubscriptions.id });
    if (saved.length === 0) {
      return res.status(409).json({ message: "Device already registered to another account" });
    }
    return res.json({ ok: true });
  });

  app.post("/api/notifications/push/unsubscribe", requireAuth, validateRequest(unsubscribeInput), async (req, res) => {
    const userId = req.session.userId;
    if (!userId) return res.status(401).json({ message: "Unauthorized" });
    const { endpoint } = req.body as z.infer<typeof unsubscribeInput.body>;
    await db
      .update(notificationPushSubscriptions)
      .set({ disabledAt: new Date() })
      .where(
        and(eq(notificationPushSubscriptions.userId, userId), eq(notificationPushSubscriptions.endpoint, endpoint))
      );
    return res.json({ ok: true });
  });

  app.post("/api/notifications/push/disable-all", requireAuth, validateRequest(emptyInput), async (req, res) => {
    const userId = req.session.userId;
    if (!userId) return res.status(401).json({ message: "Unauthorized" });
    await db
      .update(notificationPushSubscriptions)
      .set({ disabledAt: new Date() })
      .where(eq(notificationPushSubscriptions.userId, userId));
    return res.json({ ok: true });
  });
}
