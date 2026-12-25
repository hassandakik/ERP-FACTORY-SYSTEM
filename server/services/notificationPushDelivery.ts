import { and, eq, gte, inArray, lt, lte, sql } from "drizzle-orm";
import { db } from "../db";
import { clusterSingletonTick } from "../lib/clusterJobLease";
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
async function loadPushPreferences(userId: string, companyId: number) {
  // Re-check current user preference for each queued device delivery.
  const [preferences] = await db
    .select({
      muteAll: notificationPushPreferences.muteAll,
      muteErp: notificationPushPreferences.muteErp,
      muteFactory: notificationPushPreferences.muteFactory,
    })
    .from(notificationPushPreferences)
    .where(and(eq(notificationPushPreferences.userId, userId), eq(notificationPushPreferences.companyId, companyId)))
    .limit(1);
  return preferences;
}

export async function processPendingWebPush(): Promise<void> {
  if (running || !isWebPushConfigured()) return;
  running = true;
  try {
    // A worker can disappear after its final send. Once that lease expires,
    // retire the job without exceeding the same five-attempt retry budget.
    await db
      .update(notificationPushDeliveries)
      .set({ status: "failed" })
      .where(
        and(
          inArray(notificationPushDeliveries.status, ["pending", "retry", "sending"]),
          lte(notificationPushDeliveries.nextAttemptAt, new Date()),
          gte(notificationPushDeliveries.attempts, 5)
        )
      );
    // Avoid holding a database lock during external HTTP calls.
    const jobs = await db
      .select({
        id: notificationPushDeliveries.id,
        notificationId: notificationPushDeliveries.notificationId,
        subscriptionId: notificationPushDeliveries.subscriptionId,
        companyId: notifications.companyId,
        title: notifications.title,
        eventType: notifications.eventType,
        recipientUserId: notifications.recipientUserId,
      })
      .from(notificationPushDeliveries)
      .innerJoin(notifications, eq(notifications.id, notificationPushDeliveries.notificationId))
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
        .set({
          status: "sending",
          attempts: sql`${notificationPushDeliveries.attempts} + 1`,
          nextAttemptAt: new Date(Date.now() + 120_000),
        })
        .where(
          and(
            eq(notificationPushDeliveries.id, job.id),
            inArray(notificationPushDeliveries.status, ["pending", "retry", "sending"]),
            lte(notificationPushDeliveries.nextAttemptAt, new Date()),
            lt(notificationPushDeliveries.attempts, 5)
          )
        )
        .returning({ id: notificationPushDeliveries.id, attempts: notificationPushDeliveries.attempts });
      if (!claimed) continue;
      // The selected batch can be stale. The atomic claim owns one attempt;
      // an expired worker must not overwrite a newer worker's outcome.
      const ownedAttempt = and(
        eq(notificationPushDeliveries.id, job.id),
        eq(notificationPushDeliveries.attempts, claimed.attempts),
        eq(notificationPushDeliveries.status, "sending")
      );
      try {
        // Initial batch rows may be minutes old. Read revocation and account state
        // after claiming this job and immediately before the provider request.
        const [device] = await db
          .select({
            userId: notificationPushSubscriptions.userId,
            endpoint: notificationPushSubscriptions.endpoint,
            p256dh: notificationPushSubscriptions.p256dh,
            auth: notificationPushSubscriptions.auth,
            disabledAt: notificationPushSubscriptions.disabledAt,
            active: users.active,
          })
          .from(notificationPushSubscriptions)
          .innerJoin(users, eq(users.id, notificationPushSubscriptions.userId))
          .where(eq(notificationPushSubscriptions.id, job.subscriptionId))
          .limit(1);
        const isInactiveDevice = () =>
          !device || !device.active || device.disabledAt || device.userId !== job.recipientUserId;
        if (isInactiveDevice() || job.companyId == null) {
          await db.update(notificationPushDeliveries).set({ status: "cancelled" }).where(ownedAttempt);
          continue;
        }
        const access = await db
          .select({ id: userCompanyRoles.id })
          .from(userCompanyRoles)
          .where(and(eq(userCompanyRoles.companyId, job.companyId), eq(userCompanyRoles.userId, device.userId)))
          .limit(1);
        if (!access.length) {
          await db.update(notificationPushDeliveries).set({ status: "cancelled" }).where(ownedAttempt);
          continue;
        }
        const preferences = await loadPushPreferences(device.userId, job.companyId);
        if (isWebPushMuted(job.eventType, preferences)) {
          await db.update(notificationPushDeliveries).set({ status: "cancelled", lastError: null }).where(ownedAttempt);
          continue;
        }
        const code = await sendBrowserPush(
          {
            endpoint: device.endpoint,
            p256dh: device.p256dh,
            auth: device.auth,
          },
          { notificationId: job.notificationId, companyId: job.companyId, title: job.title }
        );
        const handlePushFailure = async () => {
          if (code === 404 || code === 410) {
            const [expired] = await db
              .update(notificationPushDeliveries)
              .set({ status: "expired" })
              .where(ownedAttempt)
              .returning({ id: notificationPushDeliveries.id });
            if (expired) {
              await db
                .update(notificationPushSubscriptions)
                .set({ disabledAt: new Date() })
                .where(eq(notificationPushSubscriptions.id, job.subscriptionId));
            }
          } else if (code >= 200 && code < 300) {
            const [sent] = await db
              .update(notificationPushDeliveries)
              .set({ status: "sent", deliveredAt: new Date(), lastError: null })
              .where(ownedAttempt)
              .returning({ id: notificationPushDeliveries.id });
            if (sent) {
              await db
                .update(notificationPushSubscriptions)
                .set({ lastSuccessAt: new Date() })
                .where(eq(notificationPushSubscriptions.id, job.subscriptionId));
            }
          } else {
            throw new Error(`Push provider HTTP ${code}`);
          }
        };
        await handlePushFailure();
      } catch (error: unknown) {
        const attempts = claimed.attempts;
        const updateNotification = async () => {
          await db
            .update(notificationPushDeliveries)
            .set({
              status: attempts >= 5 ? "failed" : "retry",
              nextAttemptAt: new Date(Date.now() + Math.min(3600, 30 * 2 ** attempts) * 1000),
              lastError: getLastError(error),
            })
            .where(ownedAttempt);
        };
        await updateNotification();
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
  // One instance retries at a time (audit 4.8); each attempt is still claimed atomically.
  const tick = clusterSingletonTick("webPushRetry", processPendingWebPush);
  retryTimer = setInterval(() => void tick(), 60_000);
  retryTimer.unref?.();
}

function getLastError(error: unknown) {
  return error instanceof Error ? error.message.slice(0, 200) : "Delivery error";
}
