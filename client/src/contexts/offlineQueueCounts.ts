// Extracted from ./ConnectivityContext.tsx
import { OFFLINE_MODE_ENABLED, OFFLINE_POS_CASH_ENABLED } from "@/lib/featureFlags";
import { API } from "@/lib/api/endpoints";
export interface OfflineQueueCounts {
  pending: number;
  failed: number;
  conflicts: number;
}

/**
 * Pending, failed and conflict counts of this actor's offline work. Outbox
 * counts read across a company switch or logout are dropped.
 */
export async function loadOfflineQueueCounts(): Promise<OfflineQueueCounts> {
  if (OFFLINE_POS_CASH_ENABLED && !OFFLINE_MODE_ENABLED) {
    const { queryClient } = await import("@/lib/queryClient");
    const { offlineCaptureActor } = await import("@/lib/offline/browserCapture");
    const { countBrowserOperations } = await import("@/lib/offline/browserOutbox");
    const actor = () => offlineCaptureActor(queryClient.getQueryData([API.auth.me.path]));
    const before = actor();
    const counts = await countBrowserOperations(before);
    const after = actor();
    if (!before || !after || before.companyId !== after.companyId || before.userId !== after.userId)
      return { pending: 0, failed: 0, conflicts: 0 };
    return { pending: counts.savedLocally + counts.pendingSync, failed: counts.failed, conflicts: counts.conflicts };
  }
  const { db, getConflictCount } = await import("@/lib/db");
  const { getQueue } = await import("@/lib/offlineQueue");
  const { getVerifiedOfflineReadScope } = await import("@/lib/offline/offlineReadCache");
  const { listOfflineOperations } = await import("@/lib/offline/durableOutbox");
  const { countBrowserOperations } = await import("@/lib/offline/browserOutbox");
  const actor = getVerifiedOfflineReadScope();
  const [legacyIdbCount, conflicts, durable, browser] = await Promise.all([
    db.syncQueue.count(),
    getConflictCount(),
    actor ? listOfflineOperations(actor) : Promise.resolve([]),
    countBrowserOperations(actor),
  ]);
  const currentActor = getVerifiedOfflineReadScope();
  // Discard stale async counts if a company switch or logout occurred.
  const sameScope =
    !!actor && !!currentActor && actor.companyId === currentActor.companyId && actor.userId === currentActor.userId;
  const owned = sameScope ? durable : [];
  const pending = owned.filter((item) => item.state === "pending" || item.state === "sending").length;
  const review = owned.filter(
    (item) => item.state === "conflict" || item.state === "rejected" || item.state === "needs_review"
  ).length;
  const blockedLegacy = legacyIdbCount + getQueue().length;
  // Legacy records must NEVER appear as "pending sync": only the vetted
  // actor-scoped outbox is auto-replayable. Keep the old count visible as
  // blocked for supervised recovery, without exposing record content.
  const laptop = sameScope ? browser : { savedLocally: 0, pendingSync: 0, failed: 0, conflicts: 0 };
  return {
    pending: pending + laptop.savedLocally + laptop.pendingSync,
    failed: review + blockedLegacy + laptop.failed,
    conflicts: conflicts + owned.filter((item) => item.state === "conflict").length + laptop.conflicts,
  };
}
