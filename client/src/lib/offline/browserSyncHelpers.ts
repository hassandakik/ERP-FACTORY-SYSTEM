import type { BrowserOperationRecord } from "../db";
import { captureCompanyReadSnapshot } from "../companyCacheScope";
import { offlineWritesBlocked } from "./coldStartState";
import { getVerifiedOfflineReadScope, verificationVersion } from "./saveVerifiedOfflineReadBatch";
import { isSameOfflineReadActor } from "./offlineReadScopeChecks";
import { offlineRetryDelay } from "./operationContract";
import { getBrowserOperation, openBrowserOperation, updateBrowserOperation, type BrowserActor } from "./browserOutbox";
import { browserOperationRequest, receiptPatch, responseCode } from "./browserSyncProtocol";
import { API } from "@/lib/api/endpoints";

export interface BrowserSyncSummary {
  synced: number;
  conflicts: number;
  rejected: number;
  waiting: number;
  retried: number;
  stopped: null | "paused" | "signed-out" | "offline" | "disabled" | "busy";
}

export function pauseKey(actor: BrowserActor): string {
  return `erp_offline_sync_paused:${actor.companyId}:${actor.userId}`;
}

/** Pin this attempt to one live tab generation, including a switch away and back. */
export function browserSyncScope(expected?: BrowserActor) {
  const version = verificationVersion;
  const snapshot = captureCompanyReadSnapshot();
  const actor = getVerifiedOfflineReadScope();
  if (!actor || (expected && !isSameOfflineReadActor(actor, expected))) return null;
  const current = () => {
    const tab = captureCompanyReadSnapshot();
    return (
      !offlineWritesBlocked() &&
      !tab.transitioning &&
      tab.revision === snapshot.revision &&
      tab.companyId === actor.companyId &&
      version === verificationVersion &&
      isSameOfflineReadActor(getVerifiedOfflineReadScope(), actor)
    );
  };
  return current() ? { actor, current } : null;
}

function live(response: Response): boolean {
  return response.ok && !response.redirected && !response.headers.has("X-ERP-Offline-Snapshot");
}

function sessionRead(): RequestInit {
  return {
    credentials: "include",
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout?.(15_000),
  };
}

export async function sessionActor(transport: typeof fetch): Promise<BrowserActor | null> {
  try {
    const [me, company] = await Promise.all([
      transport(API.auth.me.path, sessionRead()),
      transport("/api/auth/session-company", sessionRead()),
    ]);
    if (!live(me) || !live(company)) return null;
    const [user, scope] = await Promise.all([readJson(me), readJson(company)]);
    const id = user.id;
    if (typeof id !== "string" && typeof id !== "number") return null;
    if (user.active === false || user.isActive === false) return null;
    if (typeof scope.companyId !== "number" && typeof scope.companyId !== "string") return null;
    const actor = { userId: String(id), companyId: Number(scope.companyId) };
    return actor.userId && Number.isSafeInteger(actor.companyId) && actor.companyId > 0 ? actor : null;
  } catch {
    return null;
  }
}

export async function csrfToken(transport: typeof fetch): Promise<string | null> {
  try {
    const res = await transport("/api/csrf-token", sessionRead());
    if (!live(res)) return null;
    const body = await readJson(res);
    return typeof body.csrfToken === "string" && body.csrfToken.trim() ? body.csrfToken : null;
  } catch {
    return null;
  }
}

export function backoff(record: BrowserOperationRecord, error: string): Partial<BrowserOperationRecord> {
  const attempts = record.attempts + 1;
  return { state: "pending", attempts, nextAttemptAt: Date.now() + offlineRetryDelay(attempts), lastError: error };
}

export async function readJson(res: Response): Promise<Record<string, unknown>> {
  try {
    const body: unknown = await res.json();
    return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

type DiscardResult = "discarded" | "already-applied" | "needs-connection" | "needs-review" | "busy";

/**
 * Only a never-sent row may be abandoned locally. Reserve any cloud discard
 * before dispatch, so a tab crash leaves it on hold for another explicit
 * discard instead of accidentally posting it on reconnect.
 */
export async function discardBrowserOperation(
  actor: BrowserActor,
  id: string,
  transport: typeof fetch = fetch,
  expected?: BrowserOperationRecord
): Promise<DiscardResult> {
  const scope = browserSyncScope(actor);
  if (!scope) return "needs-review";
  const record = await getBrowserOperation(actor, id);
  if (!record || !scope.current()) return "needs-review";
  if (record.state === "synced") return "already-applied";
  if (record.state === "discarded") return "discarded";
  if (record.state === "sending") return "busy";
  const version = expected ?? record;
  if (canDiscardUnsent(record)) {
    const saved = await updateBrowserOperation(
      actor,
      id,
      { state: "discarded", lastError: null },
      version,
      scope.current
    );
    return saved ? "discarded" : "busy";
  }
  if (record.state === "needs_review" && record.lastError !== "OFFLINE_DISCARD_PENDING") return "needs-review";
  if (!isSameOfflineReadActor(await sessionActor(transport), actor) || !scope.current()) return "needs-connection";
  const token = await csrfToken(transport);
  if (!token || !scope.current()) return "needs-connection";
  let input: Record<string, unknown>;
  try {
    input = await openBrowserOperation(actor, record, { forDelivery: true });
  } catch {
    return "needs-review";
  }
  if (!scope.current()) return "needs-review";
  const reserved = await updateBrowserOperation(
    actor,
    id,
    {
      state: "needs_review",
      lastError: "OFFLINE_DISCARD_PENDING",
      conflictCode: null,
      conflictOverridable: false,
      overrideCode: null,
    },
    version,
    scope.current
  );
  if (!reserved) return "busy";
  if (!scope.current()) return "needs-review";
  return sendDiscard(actor, id, reserved, input, { token, transport });
}

async function sendDiscard(
  actor: BrowserActor,
  id: string,
  reserved: BrowserOperationRecord,
  input: Record<string, unknown>,
  { token, transport }: { token: string; transport: typeof fetch }
): Promise<DiscardResult> {
  try {
    const res = await transport(
      "/api/offline/browser-sync/operations/discard",
      browserOperationRequest(reserved, input, token, true)
    );
    const body = await readJson(res);
    if (res.status === 200 && live(res)) {
      const patch = receiptPatch(reserved, body);
      if (!patch) return "needs-review";
      const applied = patch.state === "synced";
      if (applied) patch.lastError = "OFFLINE_ALREADY_APPLIED";
      if (!(await updateBrowserOperation(actor, id, patch, reserved))) return "busy";
      return applied ? "already-applied" : "discarded";
    }
    if (res.status === 409) return await recordDiscardConflict(actor, id, reserved, responseCode(res.status, body));
    return "needs-connection";
  } catch {
    return "needs-connection";
  }
}

async function recordDiscardConflict(
  actor: BrowserActor,
  id: string,
  reserved: BrowserOperationRecord,
  code: string
): Promise<DiscardResult> {
  if (["OFFLINE_SCOPE_MISMATCH", "COMPANY_SCOPE_INVALID", "COMPANY_SESSION_CHANGED"].includes(code))
    return "needs-connection";
  await updateBrowserOperation(
    actor,
    id,
    {
      lastError: code === "OFFLINE_BROWSER_SALE_UNCONFIRMED" ? "OFFLINE_DELIVERY_UNCERTAIN" : code,
    },
    reserved
  );
  return "needs-review";
}

function canDiscardUnsent(record: BrowserOperationRecord) {
  const heldUnsent =
    record.state === "needs_review" &&
    (record.lastError === "OFFLINE_UNSENT_LEGACY" || record.lastError === "OFFLINE_UNSENT_UNREADABLE");
  return record.attempts === 0 && (record.state === "saved" || heldUnsent);
}
