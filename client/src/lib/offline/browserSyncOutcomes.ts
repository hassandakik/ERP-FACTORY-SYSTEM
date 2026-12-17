import { type BrowserActor, updateBrowserOperation } from "./browserOutbox";
import type { BrowserOperationRecord } from "../db";
import { backoff, type BrowserSyncSummary, type readJson } from "./browserSyncHelpers";
function isRejectedSyncResponse(res: Response) {
  return res.status === 403 || res.status === 422 || res.status === 400;
}

export async function handleUncommittedResponse(
  actor: BrowserActor,
  record: BrowserOperationRecord,
  res: Response,
  code: string,
  {
    summary,
    blocked,
    body,
  }: { summary: BrowserSyncSummary; blocked: Set<string>; body: Awaited<ReturnType<typeof readJson>> }
): Promise<BrowserSyncSummary | undefined> {
  if (res.status === 202) {
    await updateBrowserOperation(actor, record.id, { ...backoff(record, code), state: "waiting" });
    summary.waiting += 1;
    return;
  }
  if (res.status === 409) {
    const diverged = code === "OFFLINE_BROWSER_DIVERGENT_REPLAY";
    await updateBrowserOperation(actor, record.id, {
      state: diverged ? "needs_review" : "conflict",
      conflictCode: diverged ? null : code,
      conflictOverridable: body.overridable === true,
      overrideCode: null,
      lastError: code,
      attempts: record.attempts + 1,
    });
    summary.conflicts += 1;
    blocked.add(record.stream);
    return;
  }
  if (res.status === 401) {
    await updateBrowserOperation(actor, record.id, { state: "pending", lastError: "OFFLINE_SIGN_IN_REQUIRED" });
    return { ...summary, stopped: "signed-out" };
  }
  if (res.status === 404 && code === "OFFLINE_BROWSER_SYNC_DISABLED") {
    await updateBrowserOperation(actor, record.id, { state: "pending", lastError: code });
    return { ...summary, stopped: "disabled" };
  }
  if (isRejectedSyncResponse(res)) {
    await updateBrowserOperation(actor, record.id, {
      state: code === "OFFLINE_BROWSER_DEVICE_BOUND" ? "needs_review" : "rejected",
      lastError: code,
      attempts: record.attempts + 1,
    });
    summary.rejected += 1;
    blocked.add(record.stream);
    return;
  }
  // 408, 429, 5xx: the server could not decide now; try again later.
  await updateBrowserOperation(actor, record.id, backoff(record, code));
  summary.retried += 1;
  blocked.add(record.stream);
}
