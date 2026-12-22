// Extracted from ./syncEngine.ts
import { defined } from "@shared/defined";
import { getErrorDetails } from "@shared/errorUtils";
import { db, appendSyncLog, addConflict, type SyncQueueItem } from "./db";

const MAX_RETRY_COUNT = 5;

const BASE_BACKOFF_MS = 3_000;

const MAX_BACKOFF_MS = 120_000;

function calcNextRetryAt(retryCount: number): number {
  const backoff = Math.min(BASE_BACKOFF_MS * Math.pow(2, retryCount), MAX_BACKOFF_MS);
  return Date.now() + backoff;
}

type ErrorAction = "retry" | "permanent-fail" | "conflict" | "auth";

function classifyStatus(status: number): ErrorAction {
  if (status === 401) return "auth";
  if (status === 409) return "conflict";
  if (status >= 400 && status < 500) return "permanent-fail";
  return "retry";
}

function serverErrorMessage(errText: string): string {
  let errMsg = errText;
  try {
    errMsg = JSON.parse(errText)?.message || errText;
  } catch {
    // Malformed or absent payload — fall through to the default rather than surface a parse error.
  }
  return errMsg;
}

export async function processIdbItem(item: SyncQueueItem): Promise<"ok" | "failed" | "conflict" | "auth" | "skipped"> {
  const now = Date.now();

  if (item.nextRetryAt && item.nextRetryAt > now) return "skipped";
  // Items come from the auto-increment syncQueue table, so they always carry an id.
  const id = defined(item.id, "sync queue item id");

  if (item.retryCount >= MAX_RETRY_COUNT) {
    if (item.status !== "failed") {
      await db.syncQueue.update(id, {
        status: "failed",
        lastError: `Exceeded max retries (${MAX_RETRY_COUNT})`,
      });
    }
    return "failed";
  }

  try {
    const res = await fetch(item.url, {
      method: item.method,
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: item.payload || undefined,
    });

    if (res.status === 401) return "auth";

    if (res.ok) {
      await db.syncQueue.delete(id);
      await appendSyncLog("item_success", `Synced: ${item.description}`, { url: item.url });
      return "ok";
    }

    const errText = await res.text().catch(() => `HTTP ${res.status}`);
    const errMsg = serverErrorMessage(errText);

    const action = classifyStatus(res.status);
    if (action === "conflict") {
      const buildAddConflictInput = () => ({
        syncQueueItemId: item.id ?? null,
        entityType: item.entityType,
        operation: item.operation,
        localPayload: item.payload,
        serverResponse: errText,
        conflictReason: errMsg || `HTTP 409 from ${item.url}`,
        url: item.url,
        method: item.method,
      });
      await addConflict(buildAddConflictInput());
      await db.syncQueue.delete(id);
      await appendSyncLog("item_failed", `Conflict: ${item.description}`, { url: item.url, reason: errMsg });
      return "conflict";
    }

    if (action === "permanent-fail") {
      await db.syncQueue.update(id, {
        status: "failed",
        lastError: errMsg,
        retryCount: MAX_RETRY_COUNT,
        nextRetryAt: Number.MAX_SAFE_INTEGER,
      });
      await appendSyncLog("item_failed", `Permanent fail: ${item.description}`, { url: item.url, error: errMsg });
      return "failed";
    }
    const newCount = (item.retryCount || 0) + 1;
    await db.syncQueue.update(id, {
      status: newCount >= MAX_RETRY_COUNT ? "failed" : "pending",
      lastError: errMsg,
      retryCount: newCount,
      nextRetryAt: calcNextRetryAt(newCount),
    });
    await appendSyncLog("item_failed", `Retry ${newCount}/${MAX_RETRY_COUNT}: ${item.description}`, { url: item.url });
    return "failed";
  } catch (err) {
    const msg = getErrorDetails(err).optionalMessage || "Network error";
    const newCount = (item.retryCount || 0) + 1;
    const resolveStatus = () => newCount >= MAX_RETRY_COUNT ? "failed" : "pending";
    await db.syncQueue.update(id, {
      status: resolveStatus(),
      lastError: msg,
      retryCount: newCount,
      nextRetryAt: calcNextRetryAt(newCount),
    });
    return "failed";
  }
}
