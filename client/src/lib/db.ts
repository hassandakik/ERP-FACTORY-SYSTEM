import { OFFLINE_MODE_ENABLED } from "./featureFlags";
import { offlineError } from "@/lib/offline/offlineError";
import type { Conflict, SyncLog, SyncQueueItem, SyncState } from "./dbTypes";
import { ERPDatabase } from "./dbHelpers";
export type {
  OfflineReadSnapshot,
  LegacyRecoveryEntry,
  BrowserDeviceKey,
  BrowserReviewDraft,
  LegacyRecoveryKey,
  OfflineMeta,
  PooledRef,
  BulkFxSupplierEntry,
  BulkFxCacheEntry,
} from "./dbHelpers";
export type {
  BrowserOperationRecord,
  BrowserOperationState,
  CachedEntity,
  Conflict,
  LocalDraft,
  OfflineColdStartTicket,
  OfflinePackage,
  OfflineReadGrant,
  SyncLog,
  SyncQueueItem,
  SyncState,
} from "./dbTypes";

// ─── Dexie Database ───────────────────────────────────────────────────────────

export const db = new ERPDatabase();

// ─── Helper Functions ─────────────────────────────────────────────────────────

export async function addToSyncQueue(
  item: Omit<SyncQueueItem, "id" | "createdAt" | "retryCount" | "nextRetryAt" | "status" | "lastError">
): Promise<number> {
  // Legacy rows have no verified per-user identity or universal exactly-once
  // handling. Never create additional legacy rows under the new offline mode.
  if (OFFLINE_MODE_ENABLED) throw offlineError("OFFLINE_LEGACY_IDB_QUEUE_BLOCKED");
  const id = await db.syncQueue.add({
    ...item,
    createdAt: Date.now(),
    retryCount: 0,
    nextRetryAt: 0,
    status: "pending",
    lastError: null,
  });
  return id as number;
}

export async function getSyncQueueCount(): Promise<{ pending: number; failed: number }> {
  const [pending, failed] = await Promise.all([
    db.syncQueue.where("status").equals("pending").count(),
    db.syncQueue.where("status").equals("failed").count(),
  ]);
  return { pending, failed };
}

export async function getConflictCount(): Promise<number> {
  try {
    return await db.conflicts.where("resolved").equals(0).count();
  } catch {
    return 0;
  }
}

export async function getUnresolvedConflicts(): Promise<Conflict[]> {
  return db.conflicts.where("resolved").equals(0).reverse().sortBy("createdAt");
}

export async function resolveConflict(id: number, resolution: "local" | "server"): Promise<void> {
  await db.conflicts.update(id, {
    resolved: true,
    resolvedAt: Date.now(),
    resolution,
  });
}

export async function addConflict(
  conflict: Omit<Conflict, "id" | "createdAt" | "resolved" | "resolvedAt" | "resolution">
): Promise<void> {
  await db.conflicts.add({
    ...conflict,
    url: conflict.url || "",
    method: conflict.method || "POST",
    createdAt: Date.now(),
    resolved: false,
    resolvedAt: null,
    resolution: null,
  });
}

export async function getGlobalSyncState(): Promise<SyncState | null> {
  const state = await db.syncState.where("key").equals("global").first();
  return state ?? null;
}

export async function upsertGlobalSyncState(updates: Partial<Omit<SyncState, "id" | "key">>): Promise<void> {
  const existing = await db.syncState.where("key").equals("global").first();
  if (existing?.id !== undefined) {
    await db.syncState.update(existing.id, updates);
  } else {
    await db.syncState.add({
      key: "global",
      lastSyncedAt: null,
      lastAttemptAt: null,
      status: "idle",
      errorMessage: null,
      ...updates,
    });
  }
}

// Prune check runs every N writes instead of every write.
// A full count() scan on every log write blocks the IDB thread on Android
// WebView; throttling to 1-in-25 reduces that pressure ~25× at the cost of
// letting the table grow to at most ~524 rows before the next prune.
let _syncLogWriteCount = 0;
const SYNC_LOG_PRUNE_EVERY = 25;

export async function appendSyncLog(type: SyncLog["type"], message: string, metadata?: object): Promise<void> {
  try {
    await db.syncLogs.add({
      timestamp: Date.now(),
      type,
      message,
      metadata: metadata ? JSON.stringify(metadata) : null,
    });
    _syncLogWriteCount++;
    if (_syncLogWriteCount % SYNC_LOG_PRUNE_EVERY === 0) {
      const count = await db.syncLogs.count();
      if (count > 500) {
        const oldest = await db.syncLogs
          .orderBy("timestamp")
          .limit(count - 500)
          .primaryKeys();
        await db.syncLogs.bulkDelete(oldest as number[]);
      }
    }
  } catch {
    // Logs are best-effort; never throw
  }
}
