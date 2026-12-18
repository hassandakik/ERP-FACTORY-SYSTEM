/**
 * Standalone browser sync. A lost response is retried using the original
 * operation id. No later operation in the same stream may overtake a hold,
 * a pending acknowledgement or an active lease in a second tab.
 */
import type { BrowserOperationRecord } from "../db";
import { OFFLINE_POS_SALE_KIND } from "@shared/offlinePosCashPolicy";
import { getAppDate } from "../queryClientGetAppDate";
import {
  getBrowserOperation,
  isLegacyBrowserOperation,
  listBrowserOperations,
  openBrowserOperation,
  updateBrowserOperation,
  type BrowserActor,
} from "./browserOutbox";
import {
  browserSyncScope,
  pauseKey,
  sessionActor,
  csrfToken,
  backoff,
  readJson,
  type BrowserSyncSummary,
} from "./browserSyncHelpers";
import { isSameOfflineReadActor } from "./offlineReadScopeChecks";
import { browserOperationRequest, receiptPatch, responseCode } from "./browserSyncProtocol";
export { discardBrowserOperation, type BrowserSyncSummary } from "./browserSyncHelpers";

const LEASE_MS = 2 * 60 * 1000;
let running = false;

export function isBrowserSyncPaused(actor: BrowserActor): boolean {
  try {
    return localStorage.getItem(pauseKey(actor)) === "1";
  } catch {
    return true;
  }
}

export function setBrowserSyncPaused(actor: BrowserActor, paused: boolean): void {
  if (!browserSyncScope(actor)) return;
  try {
    if (paused) localStorage.setItem(pauseKey(actor), "1");
    else localStorage.removeItem(pauseKey(actor));
  } catch {
    // If the pause preference is unavailable, delivery stays paused.
  }
  window.dispatchEvent(new CustomEvent("erp:browser-sync-changed"));
}

function ready(record: BrowserOperationRecord, now: number): boolean {
  if (record.nextAttemptAt > now) return false;
  if (record.state === "sending") return record.updatedAt + LEASE_MS <= now;
  return record.state === "saved" || record.state === "pending" || record.state === "waiting";
}

type Decision = {
  patch: Partial<BrowserOperationRecord>;
  counter?: Exclude<keyof BrowserSyncSummary, "stopped">;
  stop?: BrowserSyncSummary["stopped"];
};

function decide(candidate: BrowserOperationRecord, status: number, body: Record<string, unknown>): Decision {
  const code = responseCode(status, body);
  const attempts = candidate.attempts + 1;
  const held = { attempts, overrideCode: null, conflictCode: null, conflictOverridable: false };
  const review = (lastError: string): Decision => ({
    patch: { ...held, state: "needs_review", lastError },
    counter: "rejected",
  });
  if (status === 200) {
    const patch = receiptPatch(candidate, body);
    if (!patch) return review("OFFLINE_RECEIPT_UNVERIFIED");
    return patch.state === "synced" ? { patch, counter: "synced" } : { patch };
  }
  if (status === 202 && (code === "PHASE9_STOCK_ITEM_NOT_YET_SYNCED" || code === "PHASE9_PC_RECORD_NOT_YET_SYNCED")) {
    return { patch: { ...backoff(candidate, code), state: "waiting" }, counter: "waiting" };
  }
  if (status >= 200 && status < 300) return review("OFFLINE_RECEIPT_UNVERIFIED");
  if (
    status === 401 ||
    [
      "OFFLINE_SCOPE_MISMATCH",
      "OFFLINE_BROWSER_COMPANY_REQUIRED",
      "COMPANY_SCOPE_INVALID",
      "COMPANY_SESSION_CHANGED",
      "CSRF_TOKEN_REQUIRED",
      "CSRF_TOKEN_MISMATCH",
    ].includes(code)
  ) {
    return { patch: { state: "pending", attempts, lastError: "OFFLINE_SIGN_IN_REQUIRED" }, stop: "signed-out" };
  }
  if (status === 404 && code === "OFFLINE_BROWSER_SYNC_DISABLED") {
    return { patch: { state: "pending", attempts, lastError: code }, stop: "disabled" };
  }
  const conflict = decideBusinessRefusal(candidate, { status, body, code }, held, review);
  if (conflict) return conflict;
  return { patch: backoff(candidate, code), counter: "retried" };
}

/** Only a matching receipt can release the next operation in the stream. */
export async function syncBrowserOperations(
  transport: typeof fetch = fetch,
  posOnly = false
): Promise<BrowserSyncSummary> {
  const summary: BrowserSyncSummary = { synced: 0, conflicts: 0, rejected: 0, waiting: 0, retried: 0, stopped: null };
  if (running) return { ...summary, stopped: "busy" };
  const scope = browserSyncScope();
  if (!scope) return { ...summary, stopped: "signed-out" };
  const { actor, current } = scope;
  running = true;
  try {
    if (isBrowserSyncPaused(actor)) return { ...summary, stopped: "paused" };
    const records = (
      await listBrowserOperations(actor, [
        "saved",
        "pending",
        "waiting",
        "sending",
        "conflict",
        "rejected",
        "needs_review",
      ])
    ).filter((record) => !posOnly || record.kind === OFFLINE_POS_SALE_KIND);
    // Do not poll the session and CSRF endpoint for records blocked behind a hold.
    const seen = new Set<string>();
    if (
      !records.some((record) => {
        if (seen.has(record.stream)) return false;
        seen.add(record.stream);
        return ready(record, Date.now());
      })
    )
      return summary;
    if (!current() || !isSameOfflineReadActor(await sessionActor(transport), actor) || !current()) {
      return { ...summary, stopped: "signed-out" };
    }
    const token = await csrfToken(transport);
    if (!token) return { ...summary, stopped: "offline" };
    const blocked = new Set<string>();
    for (const candidate of records) {
      if (!current()) return { ...summary, stopped: "signed-out" };
      if (isBrowserSyncPaused(actor)) return { ...summary, stopped: "paused" };
      if (blocked.has(candidate.stream)) continue;
      blocked.add(candidate.stream);
      if (!ready(candidate, Date.now())) continue;
      // Open before claiming. Any edit, discard or competing claim during
      // decryption invalidates the compare-and-swap below.
      let input: Record<string, unknown>;
      try {
        input = await openBrowserOperation(actor, candidate, { forDelivery: true });
      } catch {
        await holdUnreadableOperation(candidate, actor, current, summary);
        continue;
      }
      if (!current()) return { ...summary, stopped: "signed-out" };
      const record = await updateBrowserOperation(actor, candidate.id, { state: "sending" }, candidate, current);
      if (!record) continue;
      if (!current() || isBrowserSyncPaused(actor)) {
        // No POST happened on this lease. Restore eligibility immediately.
        const state = candidate.state === "sending" ? "pending" : candidate.state;
        await updateBrowserOperation(actor, record.id, { state }, record);
        return { ...summary, stopped: current() ? "paused" : "signed-out" };
      }
      const decision = await deliverClaim(record, candidate, input, { token, transport, posOnly });
      // A late acknowledgement must never replace a newer lease or decision.
      const saved = await updateBrowserOperation(actor, record.id, decision.patch, record);
      if (saved) {
        if (decision.counter) summary[decision.counter]++;
        announcePosReceipt(saved, record, input, actor, current);
        if (saved.state === "synced" || saved.state === "discarded") blocked.delete(candidate.stream);
      }
      if (decision.stop) return { ...summary, stopped: decision.stop };
    }
    return summary;
  } finally {
    running = false;
    window.dispatchEvent(new CustomEvent("erp:browser-sync-changed"));
  }
}

/** A stale button, active send, discard hold or damaged envelope cannot be released. */
async function release(
  actor: BrowserActor,
  id: string,
  approve: boolean,
  expected?: BrowserOperationRecord
): Promise<void> {
  const scope = browserSyncScope(actor);
  if (!scope) return;
  const record = await getBrowserOperation(actor, id);
  if (!record || isLegacyBrowserOperation(record)) return;
  if (approve) {
    if (record.state !== "conflict" || !record.conflictOverridable || !record.conflictCode) return;
  } else {
    const uncertain =
      record.lastError === "OFFLINE_RECEIPT_UNVERIFIED" || record.lastError === "OFFLINE_DELIVERY_UNCERTAIN";
    if (
      !(record.state === "needs_review" && uncertain) &&
      !["pending", "waiting", "conflict", "rejected"].includes(record.state)
    )
      return;
  }
  try {
    await openBrowserOperation(actor, record, { forDelivery: true });
  } catch {
    return;
  }
  if (!scope.current()) return;
  await updateBrowserOperation(
    actor,
    id,
    {
      state: "pending",
      overrideCode: approve ? record.conflictCode : null,
      conflictCode: null,
      conflictOverridable: false,
      nextAttemptAt: 0,
      lastError: null,
    },
    expected ?? record,
    scope.current
  );
}

export function retryBrowserOperation(actor: BrowserActor, id: string, expected?: BrowserOperationRecord) {
  return release(actor, id, false, expected);
}

/** The cloud rechecks both the reviewer role and the exact overridable code. */
export function approveBrowserOperation(actor: BrowserActor, id: string, expected?: BrowserOperationRecord) {
  return release(actor, id, true, expected);
}

function isEditableConflictCode(code: string) {
  return code.startsWith("PHASE9_") && !code.endsWith("_DIVERGED");
}

function decideBusinessRefusal(
  candidate: BrowserOperationRecord,
  { status, body, code }: { status: number; body: Record<string, unknown>; code: string },
  held: { attempts: number; overrideCode: null; conflictCode: null; conflictOverridable: boolean },
  review: (lastError: string) => Decision
): Decision | undefined {
  const attempts = held.attempts;
  if (status === 409) {
    // A replay mismatch or a company fence failure is not an editable conflict.
    if (!isEditableConflictCode(code) || typeof body.overridable !== "boolean") {
      return review(code);
    }
    return {
      patch: {
        state: "conflict",
        attempts,
        conflictCode: code,
        conflictOverridable: body.overridable,
        overrideCode: null,
        lastError: code,
      },
      counter: "conflicts",
    };
  }
  if (status === 403 || status === 422 || status === 400) {
    if (code === "OFFLINE_BROWSER_DEVICE_BOUND") return review(code);
    // A later permission or request failure cannot disprove a previous commit.
    if (candidate.state === "pending" || candidate.state === "sending") return review("OFFLINE_DELIVERY_UNCERTAIN");
    return { patch: { ...held, state: "rejected", lastError: code }, counter: "rejected" };
  }
  return undefined;
}

async function deliverClaim(
  record: BrowserOperationRecord,
  candidate: BrowserOperationRecord,
  input: Record<string, unknown>,
  { token, transport, posOnly }: { token: string; transport: typeof fetch; posOnly: boolean }
): Promise<Decision> {
  let decision: Decision;
  try {
    const init = browserOperationRequest(record, input, token);
    if (posOnly) {
      const headers = new Headers(init.headers);
      headers.set("X-Client-Date", getAppDate());
      init.headers = headers;
    }
    const res = await transport("/api/offline/browser-sync/operations", init);
    const body = res.redirected || res.headers.has("X-ERP-Offline-Snapshot") ? {} : await readJson(res);
    decision = decide(candidate, res.status, body);
  } catch {
    decision = { patch: backoff(record, "OFFLINE_CONNECTION_LOST"), counter: "retried", stop: "offline" };
  }
  return decision;
}

function announcePosReceipt(
  saved: BrowserOperationRecord,
  record: BrowserOperationRecord,
  input: Record<string, unknown>,
  actor: BrowserActor,
  current: () => boolean
) {
  if (saved.state === "synced" && record.kind === "pos.sale.v1" && current()) {
    const locationId = Number(input.locationId);
    if (Number.isSafeInteger(locationId) && locationId > 0) {
      window.dispatchEvent(
        new CustomEvent("erp:browser-pos-sale-synced", {
          detail: { companyId: actor.companyId, locationId },
        })
      );
    }
  }
}

async function holdUnreadableOperation(
  candidate: BrowserOperationRecord,
  actor: BrowserActor,
  current: () => boolean,
  summary: BrowserSyncSummary
) {
  const unsent = candidate.state === "saved" && candidate.attempts === 0;
  const legacy = isLegacyBrowserOperation(candidate);
  const lastError = unsent
    ? legacy
      ? "OFFLINE_UNSENT_LEGACY"
      : "OFFLINE_UNSENT_UNREADABLE"
    : legacy
      ? "OFFLINE_RECORD_LEGACY"
      : "OFFLINE_RECORD_UNREADABLE";
  if (await updateBrowserOperation(actor, candidate.id, { state: "needs_review", lastError }, candidate, current)) {
    summary.rejected++;
  }
}
