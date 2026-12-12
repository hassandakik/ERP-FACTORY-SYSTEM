import { db, type BrowserReviewDraft } from "../db";
import { OFFLINE_MODE_ENABLED } from "../featureFlags";
import { queryClient } from "../queryClientGetQueryFn";
import { API } from "@/lib/api/endpoints";
import { browserDeviceKey, keyId } from "./browserOutboxHelpers";
import { verifiedBrowserActor, prepareBrowserReviewDraftScope } from "./browserTransactionScope";
import { validateOfflinePayload } from "./operationContract";
import { offlineError } from "./offlineError";

export type ReviewDraftKind = BrowserReviewDraft["kind"];
export type ReviewDraftRef = Pick<BrowserReviewDraft, "id" | "revision" | "updatedAt">;
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_DRAFTS = 50;
const encoder = new TextEncoder();

async function access(kind: ReviewDraftKind, target: string) {
  const actor = OFFLINE_MODE_ENABLED && verifiedBrowserActor(queryClient.getQueryData([API.auth.me.path]));
  if (!actor) throw offlineError("OFFLINE_ACTOR_NOT_PREPARED");
  const guard = await prepareBrowserReviewDraftScope(actor, kind, target);
  const id = JSON.stringify([actor.companyId, actor.userId, kind, target]);
  return { actor, guard, id };
}

function associatedData(row: Omit<BrowserReviewDraft, "iv" | "sealed">) {
  return encoder.encode(JSON.stringify(["erp-review-draft-v1", row.id, row.userId, row.companyId,
    row.kind, row.target, row.revision, row.updatedAt, row.deviceId]));
}

/** No submission URL or delivery state exists in this table. It is only a
 * device-local, encrypted form draft. Never import it into a replay queue. */
export async function saveBrowserReviewDraft(kind: ReviewDraftKind, target: string, value: unknown): Promise<ReviewDraftRef> {
  const json = JSON.stringify(value);
  if (!json || encoder.encode(json).byteLength > MAX_BYTES || !validateOfflinePayload(JSON.parse(json))) {
    throw offlineError("OFFLINE_UNSAFE_PAYLOAD");
  }
  const { actor, guard, id } = await access(kind, target);
  const before = await db.browserReviewDrafts.get(id);
  const device = await browserDeviceKey(actor);
  const row = { id, companyId: actor.companyId, userId: actor.userId, kind, target, revision: crypto.randomUUID(), updatedAt: Date.now(), deviceId: device.deviceId };
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: associatedData(row) }, device.key, encoder.encode(json));
  guard();
  await db.transaction("rw", db.browserReviewDrafts, db.browserDeviceKeys, async () => {
    guard();
    const latest = await db.browserReviewDrafts.get(id);
    const key = await db.browserDeviceKeys.get(keyId(actor));
    if (latest?.revision !== before?.revision || key?.deviceId !== device.deviceId) {
      throw offlineError("OFFLINE_RECORD_CHANGED");
    }
    if (!latest && await db.browserReviewDrafts.where("[companyId+userId]").equals([actor.companyId, actor.userId]).count() >= MAX_DRAFTS) {
      throw offlineError("OFFLINE_DRAFT_LIMIT");
    }
    guard();
    await db.browserReviewDrafts.put({ ...row, iv: iv.buffer, sealed });
    guard();
  });
  return { id, revision: row.revision, updatedAt: row.updatedAt };
}

export async function openBrowserReviewDraft(kind: ReviewDraftKind, target: string) {
  const { actor, guard, id } = await access(kind, target);
  const row = await db.browserReviewDrafts.get(id);
  if (!row) return null;
  if (row.id !== id || row.userId !== actor.userId || row.companyId !== actor.companyId ||
      row.kind !== kind || row.target !== target || row.iv.byteLength !== 12 ||
      row.sealed.byteLength > MAX_BYTES + 16) throw offlineError("OFFLINE_RECORD_UNREADABLE");
  const device = await db.browserDeviceKeys.get(keyId(actor));
  if (!device || device.deviceId !== row.deviceId) throw offlineError("OFFLINE_DEVICE_KEY_MISSING");
  const bytes = await crypto.subtle.decrypt({ name: "AES-GCM", iv: row.iv, additionalData: associatedData(row) }, device.key, row.sealed);
  const value: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  const latest = await db.browserReviewDrafts.get(id);
  guard();
  if (latest?.revision !== row.revision || !validateOfflinePayload(value)) throw offlineError("OFFLINE_RECORD_CHANGED");
  return { value, ref: { id, revision: row.revision, updatedAt: row.updatedAt }, guard };
}

/** An explicit discard, or the exact version used by a successful online
 * posting. A newer draft from another tab is never deleted. */
export async function discardBrowserReviewDraft(kind: ReviewDraftKind, target: string, expected?: ReviewDraftRef): Promise<boolean> {
  const { guard, id } = await access(kind, target);
  return db.transaction("rw", db.browserReviewDrafts, async () => {
    const row = await db.browserReviewDrafts.get(id);
    guard();
    if (!row || (expected && (expected.id !== id || row.revision !== expected.revision))) return false;
    await db.browserReviewDrafts.delete(id);
    guard();
    return true;
  });
}
