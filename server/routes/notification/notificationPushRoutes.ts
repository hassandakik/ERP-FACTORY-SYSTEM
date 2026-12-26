import type { Express, Request, Response } from "express";
import { and, eq, isNull } from "drizzle-orm";
import { DEFAULT_PUSH_MUTE_PREFERENCES } from "../../services/notificationPushPolicy";
import { z } from "zod";
import { db } from "../../db";
import { requireAuth } from "../../auth";
import { notificationPushSubscriptions, notificationPushPreferences, userCompanyRoles } from "@shared/schema";
import { webPushPublicKey, isWebPushConfigured, validateBrowserSubscription } from "../../services/webPushTransport";
import { startWebPushRetryWorker } from "../../services/notificationPushDelivery";
import { validateRequest, emptyQuery, emptyBody, type RequestSchemas } from "../../lib/validateRequest";
import { apiError } from "@shared/i18n/serverMessages";
import { sha256Hex } from "../../lib/sha256";
import { sendHttpError } from "../../lib/httpHandlers";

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
const pushPreferencesInput = {
  query: emptyQuery,
  body: z.strictObject({ muteAll: z.boolean(), muteErp: z.boolean(), muteFactory: z.boolean() }),
} satisfies RequestSchemas;

function matchesExpectedPushAccount(req: Request, res: Response): boolean {
  const expectedUserId = req.get("X-Expected-Push-User-Id");
  // Older clients remain supported; a supplied identity is only an assertion,
  // never authorization to act as that user.
  if (expectedUserId !== undefined && expectedUserId !== req.session.userId) {
    res.status(409).json({ code: "PUSH_ACCOUNT_CHANGED", message: "Could not check push settings" });
    return false;
  }
  return true;
}

export function registerPushSubscriptionRoutes(app: Express): void {
  // This worker is disabled unless the environment has a valid public key.
  startWebPushRetryWorker();

  app.get("/api/notifications/push/config", requireAuth, async (req, res) => {
    if (!matchesExpectedPushAccount(req, res)) return;
    const publicKey = webPushPublicKey();
    res.setHeader("Cache-Control", "private, no-store");
    return res.json({ enabled: isWebPushConfigured(), publicKey });
  });

  app.get("/api/notifications/push/devices", requireAuth, validateRequest(emptyInput), async (req, res) => {
    if (!matchesExpectedPushAccount(req, res)) return;
    const userId = req.session.userId;
    if (!userId) return res.status(401).json(apiError("AUTH_REQUIRED"));
    const records = await db
      .select({
        id: notificationPushSubscriptions.id,
        // Do not reveal endpoint or subscription secrets in device listing.
        endpoint: notificationPushSubscriptions.endpoint,
        userAgent: notificationPushSubscriptions.userAgent,
        createdAt: notificationPushSubscriptions.createdAt,
        lastSuccessAt: notificationPushSubscriptions.lastSuccessAt,
      })
      .from(notificationPushSubscriptions)
      .where(and(eq(notificationPushSubscriptions.userId, userId), isNull(notificationPushSubscriptions.disabledAt)));
    return res.json(
      records.map(({ endpoint, ...record }) => ({
        ...record,
        endpointHash: sha256Hex(endpoint),
      }))
    );
  });

  // User-controlled push preferences are independent of the in-app inbox and recipient rules.
  app.get("/api/notifications/push/preferences", requireAuth, validateRequest(emptyInput), async (req, res) => {
    try {
      if (!matchesExpectedPushAccount(req, res)) return;
      const userId = req.session.userId;
      const companyId = req.session.currentCompanyId;
      if (!userId) return res.status(401).json(apiError("AUTH_REQUIRED"));
      if (!companyId) return res.status(400).json({ message: "Select a company first" });
      const membership = await db
        .select({ id: userCompanyRoles.id })
        .from(userCompanyRoles)
        .where(and(eq(userCompanyRoles.companyId, companyId), eq(userCompanyRoles.userId, userId)))
        .limit(1);
      if (!membership.length) return res.status(403).json({ message: "Company access denied" });
      const [preferences] = await db
        .select({
          muteAll: notificationPushPreferences.muteAll,
          muteErp: notificationPushPreferences.muteErp,
          muteFactory: notificationPushPreferences.muteFactory,
        })
        .from(notificationPushPreferences)
        .where(
          and(eq(notificationPushPreferences.companyId, companyId), eq(notificationPushPreferences.userId, userId))
        )
        .limit(1);
      res.setHeader("Cache-Control", "private, no-store");
      return res.json(preferences ?? DEFAULT_PUSH_MUTE_PREFERENCES);
    } catch (error: unknown) {
      return sendHttpError(res, error, { message: "Could not read push preferences" });
    }
  });

  app.put(
    "/api/notifications/push/preferences",
    requireAuth,
    validateRequest(pushPreferencesInput),
    async (req, res) => {
      try {
        if (!matchesExpectedPushAccount(req, res)) return;
        const userId = req.session.userId;
        const companyId = req.session.currentCompanyId;
        if (!userId) return res.status(401).json(apiError("AUTH_REQUIRED"));
        if (!companyId) return res.status(400).json({ message: "Select a company first" });
        const membership = await db
          .select({ id: userCompanyRoles.id })
          .from(userCompanyRoles)
          .where(and(eq(userCompanyRoles.companyId, companyId), eq(userCompanyRoles.userId, userId)))
          .limit(1);
        if (!membership.length) return res.status(403).json({ message: "Company access denied" });
        const { muteAll, muteErp, muteFactory } = req.body as z.infer<typeof pushPreferencesInput.body>;
        const [updated] = await db
          .insert(notificationPushPreferences)
          .values({ userId, companyId, muteAll, muteErp, muteFactory })
          .onConflictDoUpdate({
            target: [notificationPushPreferences.userId, notificationPushPreferences.companyId],
            set: { muteAll, muteErp, muteFactory, updatedAt: new Date() },
          })
          .returning({
            muteAll: notificationPushPreferences.muteAll,
            muteErp: notificationPushPreferences.muteErp,
            muteFactory: notificationPushPreferences.muteFactory,
          });
        res.setHeader("Cache-Control", "private, no-store");
        return res.json(updated);
      } catch (error: unknown) {
        return sendHttpError(res, error, { message: "Could not save push preferences" });
      }
    }
  );

  app.post("/api/notifications/push/subscribe", requireAuth, validateRequest(subscribeInput), async (req, res) => {
    if (!matchesExpectedPushAccount(req, res)) return;
    const userId = req.session.userId;
    if (!userId) return res.status(401).json(apiError("AUTH_REQUIRED"));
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
    if (!matchesExpectedPushAccount(req, res)) return;
    const userId = req.session.userId;
    if (!userId) return res.status(401).json(apiError("AUTH_REQUIRED"));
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
    if (!matchesExpectedPushAccount(req, res)) return;
    const userId = req.session.userId;
    if (!userId) return res.status(401).json(apiError("AUTH_REQUIRED"));
    await db
      .update(notificationPushSubscriptions)
      .set({ disabledAt: new Date() })
      .where(eq(notificationPushSubscriptions.userId, userId));
    return res.json({ ok: true });
  });
}
