import { panelsText } from "@/i18n/catalog/panels";
import { getErrorDetails } from "@shared/errorUtils";
import { offlineWritesBlocked } from "./offline/coldStartState";
import { OFFLINE_MODE_ENABLED, OFFLINE_POS_CASH_ENABLED } from "./featureFlags";
import { db, appendSyncLog, upsertGlobalSyncState, type SyncQueueItem } from "./db";
import { getQueue, removeFromQueue, updateItemStatus as updateLegacyStatus, setLastSynced } from "./offlineQueue";
import { processIdbItem } from "./syncEngineHelpers";

// ─── State ────────────────────────────────────────────────────────────────────

let syncInProgress = false;

export function isSyncInProgress(): boolean {
  return syncInProgress;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function emitSyncEvent(detail: {
  syncing?: boolean;
  lastSyncedAt?: number;
  error?: string;
  conflictDetected?: boolean;
}) {
  window.dispatchEvent(new CustomEvent("erp:sync", { detail }));
}

// ─── Legacy localStorage Queue Processor ──────────────────────────────────────

async function processLegacyItem(item: ReturnType<typeof getQueue>[0]): Promise<"ok" | "failed" | "auth"> {
  try {
    const res = await fetch(item.url, {
      method: item.method,
      headers: {
        "Content-Type": "application/json",
        ...(item.clientDate ? { "X-Client-Date": item.clientDate } : {}),
      },
      credentials: "include",
      body: item.body || undefined,
    });

    if (res.status === 401) return "auth";

    if (res.ok) {
      removeFromQueue(item.id);
      return "ok";
    }

    const errText = await res.text().catch(() => `HTTP ${res.status}`);
    let errMsg = errText;
    try {
      errMsg = JSON.parse(errText)?.message || errText;
    } catch {
      // Malformed or absent payload — fall through to the default rather than surface a parse error.
    }
    updateLegacyStatus(item.id, "failed", errMsg);
    return "failed";
  } catch {
    updateLegacyStatus(item.id, "failed", "Network error");
    return "failed";
  }
}

// ─── Queue Deduplication ─────────────────────────────────────────────────────

export async function deduplicateQueue(): Promise<void> {
  try {
    const pending = await db.syncQueue.where("status").equals("pending").toArray();
    const seen = new Map<string, SyncQueueItem>();

    for (const item of pending) {
      if ((item.method === "PATCH" || item.method === "PUT") && item.id !== undefined) {
        const key = `${item.method}:${item.url}`;
        const prev = seen.get(key);
        if (prev && prev.id !== undefined) {
          if (item.id > prev.id) {
            await db.syncQueue.delete(prev.id);
            seen.set(key, item);
          } else {
            await db.syncQueue.delete(item.id);
          }
        } else {
          seen.set(key, item);
        }
      }
    }
  } catch {
    // Non-critical
  }
}

// ─── Main Sync Entry Point ────────────────────────────────────────────────────

export async function runSync(): Promise<void> {
  if (offlineWritesBlocked()) return;
  if (OFFLINE_MODE_ENABLED || OFFLINE_POS_CASH_ENABLED) {
    await runVerifiedSync();
    return;
  }
  if (syncInProgress) return;
  syncInProgress = true;
  emitSyncEvent({ syncing: true });

  await upsertGlobalSyncState({
    lastAttemptAt: Date.now(),
    status: "syncing",
    errorMessage: null,
  });
  await appendSyncLog("sync_start", "Sync started");

  const progress = { authFailed: false, conflictDetected: false, successCount: 0, failCount: 0 };

  try {
    await deduplicateQueue();
    await processReadyQueue(progress);
    if (!progress.authFailed) await processLegacyQueue(progress);

    const { conflictDetected, successCount, failCount } = progress;
    const ts = Date.now();
    setLastSynced();
    await upsertGlobalSyncState({
      lastSyncedAt: ts,
      lastAttemptAt: ts,
      status: "idle",
      errorMessage: null,
    });

    emitSyncEvent({ syncing: false, lastSyncedAt: ts, conflictDetected });
    await appendSyncLog(
      "sync_end",
      `Sync done: ${successCount} ok, ${failCount} failed${conflictDetected ? ", conflicts detected" : ""}`
    );
  } catch (err) {
    const msg = getErrorDetails(err).optionalMessage || panelsText("panels.syncError");
    await upsertGlobalSyncState({ status: "error", errorMessage: msg });
    emitSyncEvent({ syncing: false, error: msg });
    await appendSyncLog("error", `Sync error: ${msg}`);
  } finally {
    syncInProgress = false;
  }

  if (progress.authFailed) {
    window.location.href = "/login";
  }
}

interface SyncProgress {
  authFailed: boolean;
  conflictDetected: boolean;
  successCount: number;
  failCount: number;
}

function recordSyncResult(progress: SyncProgress, result: Awaited<ReturnType<typeof processIdbItem>>) {
  if (result === "auth") progress.authFailed = true;
  if (result === "ok") progress.successCount++;
  if (result === "failed") progress.failCount++;
  if (result === "conflict") progress.conflictDetected = true;
}

async function processReadyQueue(progress: SyncProgress) {
  const now = Date.now();
  const pending = await db.syncQueue.where("status").equals("pending").toArray();
  const ready = pending.filter((item) => !item.nextRetryAt || item.nextRetryAt <= now);
  for (const item of ready) {
    recordSyncResult(progress, await processIdbItem(item));
    if (progress.authFailed) break;
  }
}

async function processLegacyQueue(progress: SyncProgress) {
  const pending = getQueue().filter((item) => item.status === "pending");
  for (const item of pending) {
    recordSyncResult(progress, await processLegacyItem(item));
    if (progress.authFailed) break;
  }
}

async function runVerifiedSync(): Promise<void> {
  if (syncInProgress) return;
  syncInProgress = true;
  emitSyncEvent({ syncing: true });
  try {
    // The legacy localStorage/IDB replay engines are intentionally excluded
    // from the new offline mode: they do not have universal exactly-once
    // protection and may have no trustworthy actor identity.
    const { deliverOfflineOperations } = await import("./offline/durableOutbox");
    if (offlineWritesBlocked()) {
      emitSyncEvent({ syncing: false });
      return;
    }
    const result = OFFLINE_MODE_ENABLED ? await deliverOfflineOperations() : { conflicts: 0 };
    // Standalone browser offline mode: operations saved on this laptop go
    // straight to the cloud, each confirmed by its own receipt.
    const { syncBrowserOperations } = await import("./offline/browserSync");
    const browser = await syncBrowserOperations(fetch, !OFFLINE_MODE_ENABLED);
    if (browser.synced > 0) {
      // Refresh active business reads only after a verified cloud receipt.
      // Cache refresh errors cannot change the posting decision.
      void import("./queryClient")
        .then(({ queryClient }) => queryClient.invalidateQueries({ refetchType: "active" }, { cancelRefetch: false }))
        .catch(() => undefined);
    }
    // The device's HTTP 2xx only confirms an approved LAN/cloud server
    // accepted the voucher request. It does NOT prove Phase 8 cloud apply.
    // Never stamp the global "last synced" field until a separately
    // verified, scoped cloud-applied receipt establishes that fact.
    emitSyncEvent({
      syncing: false,
      conflictDetected: result.conflicts > 0 || browser.conflicts > 0,
    });
  } catch (error) {
    emitSyncEvent({
      syncing: false,
      error: getErrorDetails(error).optionalMessage || "OFFLINE_DELIVERY_FAILED",
    });
  } finally {
    syncInProgress = false;
  }
}
