import { and, eq, inArray, lte } from "drizzle-orm";
import { db } from "../db";
import { logger } from "../lib/logger";
import {
  notifications,
  notificationPushDeliveries,
  notificationPushSubscriptions,
  notificationPushPreferences,
  userCompanyRoles,
  users,
} from "@shared/schema";
import { sendBrowserPush, isWebPushConfigured } from "./webPushTransport";
import { isWebPushMuted } from "./notificationPushPolicy";

let running = false;
export async function processPendingWebPush(): Promise<void> {
  if (running || !isWebPushConfigured()) return;
  running = true;
  try {
    // Avoid holding a database lock during external HTTP calls.
    const jobs = await db
      .select({
        id: notificationPushDeliveries.id,
        attempts: notificationPushDeliveries.attempts,
        notificationId: notificationPushDeliveries.notificationId,
        subscriptionId: notificationPushDeliveries.subscriptionId,
        userId: notificationPushSubscriptions.userId,
        endpoint: notificationPushSubscriptions.endpoint,
        p256dh: notificationPushSubscriptions.p256dh,
        auth: notificationPushSubscriptions.auth,
        companyId: notifications.companyId,
        title: notifications.title,
        eventType: notifications.eventType,
        recipientUserId: notifications.recipientUserId,
        active: users.active,
        disabledAt: notificationPushSubscriptions.disabledAt,
      })
      .from(notificationPushDeliveries)
      .innerJoin(
        notificationPushSubscriptions,
        eq(notificationPushSubscriptions.id, notificationPushDeliveries.subscriptionId)
      )
      .innerJoin(notifications, eq(notifications.id, notificationPushDeliveries.notificationId))
      .innerJoin(users, eq(users.id, notificationPushSubscriptions.userId))
      .where(
        and(
          inArray(notificationPushDeliveries.status, ["pending", "retry", "sending"]),
          lte(notificationPushDeliveries.nextAttemptAt, new Date())
        )
      )
      .limit(25);
    for (const job of jobs) {
      const [claimed] = await db
        .update(notificationPushDeliveries)
        .set({ status: "sending", attempts: job.attempts + 1, nextAttemptAt: new Date(Date.now() + 120_000) })
        .where(
          and(
            eq(notificationPushDeliveries.id, job.id),
            inArray(notificationPushDeliveries.status, ["pending", "retry", "sending"]),
            lte(notificationPushDeliveries.nextAttemptAt, new Date())
          )
        )
        .returning({ id: notificationPushDeliveries.id });
      if (!claimed) continue;
      try {
        if (!job.active || job.disabledAt || job.userId !== job.recipientUserId || job.companyId == null) {
          await db
            .update(notificationPushDeliveries)
            .set({ status: "cancelled" })
            .where(eq(notificationPushDeliveries.id, job.id));
          continue;
        }
        const access = await db
          .select({ id: userCompanyRoles.id })
          .from(userCompanyRoles)
          .where(and(eq(userCompanyRoles.companyId, job.companyId), eq(userCompanyRoles.userId, job.userId)))
          .limit(1);
        if (!access.length) {
          await db
            .update(notificationPushDeliveries)
            .set({ status: "cancelled" })
            .where(eq(notificationPushDeliveries.id, job.id));
          continue;
        }
        // Re-check current user preference for each queued device delivery.
        const [preferences] = await db
          .select({
            muteAll: notificationPushPreferences.muteAll,
            muteErp: notificationPushPreferences.muteErp,
            muteFactory: notificationPushPreferences.muteFactory,
          })
          .from(notificationPushPreferences)
          .where(
            and(
              eq(notificationPushPreferences.userId, job.userId),
              eq(notificationPushPreferences.companyId, job.companyId)
            )
          )
          .limit(1);
        if (isWebPushMuted(job.eventType, preferences)) {
          await db
            .update(notificationPushDeliveries)
            .set({ status: "cancelled", lastError: null })
            .where(eq(notificationPushDeliveries.id, job.id));
          continue;
        }
        const code = await sendBrowserPush(
          {
            endpoint: job.endpoint,
            p256dh: job.p256dh,
            auth: job.auth,
          },
          { notificationId: job.notificationId, companyId: job.companyId, title: job.title }
        );
        if (code === 404 || code === 410) {
          await db
            .update(notificationPushSubscriptions)
            .set({ disabledAt: new Date() })
            .where(eq(notificationPushSubscriptions.id, job.subscriptionId));
          await db
            .update(notificationPushDeliveries)
            .set({ status: "expired" })
            .where(eq(notificationPushDeliveries.id, job.id));
        } else if (code >= 200 && code < 300) {
          await db
            .update(notificationPushDeliveries)
            .set({ status: "sent", deliveredAt: new Date(), lastError: null })
            .where(eq(notificationPushDeliveries.id, job.id));
          await db
            .update(notificationPushSubscriptions)
            .set({ lastSuccessAt: new Date() })
            .where(eq(notificationPushSubscriptions.id, job.subscriptionId));
        } else {
          throw new Error(`Push provider HTTP ${code}`);
        }
      } catch (error: unknown) {
        const attempts = job.attempts + 1;
        await db
          .update(notificationPushDeliveries)
          .set({
            status: attempts >= 5 ? "failed" : "retry",
            nextAttemptAt: new Date(Date.now() + Math.min(3600, 30 * 2 ** attempts) * 1000),
            lastError: error instanceof Error ? error.message.slice(0, 200) : "Delivery error",
          })
          .where(eq(notificationPushDeliveries.id, job.id));
      }
    }
  } finally {
    running = false;
  }
}

/** Start exactly once; only the existing notification flow calls this. */
let retryTimer: ReturnType<typeof setInterval> | undefined;
export function startWebPushRetryWorker(): void {
  if (retryTimer || !isWebPushConfigured()) return;
  void processPendingWebPush().catch((error: unknown) =>
    logger.error("[WebPush] startup retry failed", { message: String(error) })
  );
  retryTimer = setInterval(
    () =>
      void processPendingWebPush().catch((error: unknown) =>
        logger.error("[WebPush] retry worker error", { message: String(error) })
      ),
    60_000
  );
  retryTimer.unref?.();
}
