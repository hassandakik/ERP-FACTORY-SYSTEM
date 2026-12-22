/**
 * Standalone browser sync. A lost response is retried using the original
 * operation id. No later operation in the same stream may overtake a hold,
 * a pending acknowledgement or an active lease in a second tab.
 */
import type { BrowserOperationRecord } from "../db";
import { backoff, type BrowserSyncSummary } from "./browserSyncHelpers";
import { receiptPatch, responseCode } from "./browserSyncProtocol";

export type Decision = {
  patch: Partial<BrowserOperationRecord>;
  counter?: Exclude<keyof BrowserSyncSummary, "stopped">;
  stop?: BrowserSyncSummary["stopped"];
};

export function decide(candidate: BrowserOperationRecord, status: number, body: Record<string, unknown>): Decision {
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
  if (isDeferredSync(status, code)) {
    return { patch: { ...backoff(candidate, code), state: "waiting" }, counter: "waiting" };
  }
  if (isUnverifiedSuccess(status)) return review("OFFLINE_RECEIPT_UNVERIFIED");
  if (requiresLogin(status, code)) {
    return { patch: { state: "pending", attempts, lastError: "OFFLINE_SIGN_IN_REQUIRED" }, stop: "signed-out" };
  }
  if (status === 404 && code === "OFFLINE_BROWSER_SYNC_DISABLED") {
    return { patch: { state: "pending", attempts, lastError: code }, stop: "disabled" };
  }
  const conflict = decideBusinessRefusal(candidate, { status, body, code }, held, review);
  if (conflict) return conflict;
  return { patch: backoff(candidate, code), counter: "retried" };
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

function isDeferredSync(status: number, code: string) {
  return status === 202 && (code === "PHASE9_STOCK_ITEM_NOT_YET_SYNCED" || code === "PHASE9_PC_RECORD_NOT_YET_SYNCED");
}

function isUnverifiedSuccess(status: number) {
  return status >= 200 && status < 300;
}

function requiresLogin(status: number, code: string) {
  return (
    status === 401 ||
    [
      "OFFLINE_SCOPE_MISMATCH",
      "OFFLINE_BROWSER_COMPANY_REQUIRED",
      "COMPANY_SCOPE_INVALID",
      "COMPANY_SESSION_CHANGED",
      "CSRF_TOKEN_REQUIRED",
      "CSRF_TOKEN_MISMATCH",
    ].includes(code)
  );
}
