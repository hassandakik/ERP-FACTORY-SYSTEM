import { db, type BrowserOperationRecord, type BrowserOperationState } from "../db";
import { keyId, validActor, type BrowserActor, type SavedBrowserOperation } from "./browserOutboxHelpers";
import { isLegacyBrowserOperation } from "./browserOperationSeal";
import { offlineError } from "./offlineError";

const DUPLICATE_WINDOW_MS = 2 * 60 * 1000;

export function owned(actor: BrowserActor, record: BrowserOperationRecord | undefined): record is BrowserOperationRecord {
  return validActor(actor) && !!record && record.companyId === actor.companyId && record.userId === actor.userId;
}

export async function listBrowserOperations(
  actor: BrowserActor,
  states?: readonly BrowserOperationState[]
): Promise<BrowserOperationRecord[]> {
  if (!validActor(actor)) return [];
  const rows = await db.browserOperations.where("[companyId+userId]").equals([actor.companyId, actor.userId]).toArray();
  return rows
    .filter((row) => !states || states.includes(row.state))
    .sort((a, b) => a.createdAt - b.createdAt || a.localRef - b.localRef);
}

export async function getBrowserOperation(actor: BrowserActor, id: string): Promise<BrowserOperationRecord | null> {
  const record = await db.browserOperations.get(id);
  return owned(actor, record) ? record : null;
}

/** Includes the claim timestamp, delivery state, attempts and sealed revision. All fields are scalar. */
export function sameBrowserOperation(a: BrowserOperationRecord, b: BrowserOperationRecord): boolean {
  const fields = Object.keys(a) as (keyof BrowserOperationRecord)[];
  return fields.length === Object.keys(b).length && fields.every((field) => a[field] === b[field]);
}

export function nextTimestamp(row: BrowserOperationRecord): number {
  return Math.max(Date.now(), row.updatedAt + 1);
}

async function duplicateOf(candidate: BrowserOperationRecord, now: number): Promise<BrowserOperationRecord | undefined> {
  const rows = await listBrowserOperations(candidate);
  return rows.find((row) =>
    row.id !== candidate.id && row.kind === candidate.kind && row.state !== "discarded" &&
    row.inputHash === candidate.inputHash && Math.abs(now - row.createdAt) < DUPLICATE_WINDOW_MS
  );
}

/**
 * One transaction owns duplicate detection, reference allocation and append.
 * A competing insert with different input advances the counter. Return null
 * so the caller seals a fresh reference without waiting on crypto inside Dexie.
 */
export async function appendBrowserOperation(
  row: BrowserOperationRecord,
  guard?: () => void
): Promise<SavedBrowserOperation | null> {
  return db.transaction("rw", db.browserDeviceKeys, db.browserOperations, async () => {
    const device = await db.browserDeviceKeys.get(keyId(row));
    if (!device?.fingerprintKey || device.deviceId !== row.deviceId) throw offlineError("OFFLINE_DEVICE_KEY_MISSING");
    // POS can supply a stable cart UUID across online and offline attempts.
    // Never recycle it, even after the short double-click window has elapsed.
    const existing = await db.browserOperations.get(row.id);
    if (existing && (!owned(row, existing) || existing.state === "discarded" ||
      existing.kind !== row.kind || existing.inputHash !== row.inputHash)) {
      throw offlineError("OFFLINE_BROWSER_DIVERGENT_REPLAY");
    }
    const recent = existing ?? await duplicateOf(row, row.createdAt);
    guard?.();
    if (recent) return { record: recent, duplicate: true };
    if (device.nextLocalRef !== row.localRef) return null;
    await db.browserDeviceKeys.put({ ...device, nextLocalRef: row.localRef + 1 });
    guard?.();
    await db.browserOperations.add(row);
    return { record: row, duplicate: false };
  });
}

export function browserOperationEditable(record: BrowserOperationRecord): boolean {
  return !["receiving.container-offload.v1", "factory.request.v1", "customer.create.v1", "supplier.create.v1", "properties.rent-receipt.v1"].includes(record.kind) && !isLegacyBrowserOperation(record) &&
    ((record.state === "saved" && record.attempts === 0) ||
      record.state === "conflict" || record.state === "rejected" || record.state === "waiting");
}

export async function replaceBrowserOperation(
  before: BrowserOperationRecord,
  after: BrowserOperationRecord,
  guard?: () => void
): Promise<void> {
  await db.transaction("rw", db.browserOperations, db.browserDeviceKeys, async () => {
    const current = await db.browserOperations.get(before.id);
    if (!current || !sameBrowserOperation(current, before) || !browserOperationEditable(current)) {
      throw offlineError("OFFLINE_RECORD_CHANGED");
    }
    const device = await db.browserDeviceKeys.get(keyId(current));
    if (!device?.fingerprintKey || device.deviceId !== current.deviceId) throw offlineError("OFFLINE_DEVICE_KEY_MISSING");
    if (await duplicateOf(after, Date.now())) throw offlineError("OFFLINE_ALREADY_SAVED_ON_DEVICE");
    guard?.();
    await db.browserOperations.put(after);
  });
}

const DELIVERY_FIELDS = new Set([
  "state", "attempts", "nextAttemptAt", "lastError", "conflictCode", "conflictOverridable",
  "overrideCode", "cloudRef", "outcome", "syncedAt",
]);

/** A late HTTP response or stale review cannot overwrite a newer claim, edit or receipt. */
export async function updateBrowserOperation(
  actor: BrowserActor,
  id: string,
  patch: Partial<BrowserOperationRecord>,
  expected?: BrowserOperationRecord,
  guard?: () => boolean
): Promise<BrowserOperationRecord | null> {
  const changes = { ...patch };
  if (Object.keys(changes).some((key) => !DELIVERY_FIELDS.has(key))) throw offlineError("OFFLINE_RECORD_CHANGED");
  return db.transaction("rw", db.browserOperations, async () => {
    const current = await db.browserOperations.get(id);
    if (!owned(actor, current) || current.state === "synced" || current.state === "discarded") return null;
    if (expected && !sameBrowserOperation(current, expected)) return null;
    // A lease may be cancelled *before* transport starts, while the owner
    // still holds that exact revision of an unsent row.
    if (changes.state === "saved" && !(expected && current.state === "sending" && current.attempts === 0)) return null;
    if (changes.attempts !== undefined && changes.attempts < current.attempts) return null;
    const next = { ...current, ...changes, updatedAt: nextTimestamp(current) };
    if (guard && !guard()) return null;
    await db.browserOperations.put(next);
    return next;
  });
}

/** Prune only this actor's finished records, in the same transaction as the state check. */
export async function clearFinishedBrowserOperations(actor: BrowserActor, olderThanMs = 0): Promise<number> {
  return db.transaction("rw", db.browserOperations, async () => {
    const cutoff = Date.now() - olderThanMs;
    const done = (await listBrowserOperations(actor, ["synced", "discarded"])).filter((row) => row.updatedAt <= cutoff);
    await db.browserOperations.bulkDelete(done.map((row) => row.id));
    return done.length;
  });
}
