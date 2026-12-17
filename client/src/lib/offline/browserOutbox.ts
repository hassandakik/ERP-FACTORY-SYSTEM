/**
 * Durable browser operations. Only generic types and delivery metadata are
 * readable in new records. An authenticated envelope binds the device, actor,
 * operation id, local reference and payload before the server ever sees it.
 */
import { defined } from "@shared/defined";
import { db, type BrowserOperationRecord, type BrowserOperationState } from "../db";
import { offlineError } from "./offlineError";
import { OFFLINE_MODE_ENABLED, OFFLINE_POS_CASH_ENABLED } from "../featureFlags";
import { isOfflinePosCashInput, OFFLINE_POS_SALE_KIND } from "@shared/offlinePosCashPolicy";
import { supportedOfflineKind } from "./offlineCoverage";
import { defined } from "@shared/defined";
import {
  BROWSER_LOCAL_REF_BASE,
  UNSYNCED_STATES,
  ATTENTION_STATES,
  validActor,
  keyId,
  browserDeviceKey,
  type BrowserActor,
  type BrowserOperationStatus,
  type SavedBrowserOperation,
  type BrowserQueueCounts,
} from "./browserOutboxHelpers";
import {
  browserInputHash,
  browserOperationJson,
  sealBrowserOperation,
  unsealBrowserOperation,
} from "./browserOperationSeal";
import {
  appendBrowserOperation,
  browserOperationEditable,
  getBrowserOperation,
  listBrowserOperations,
  nextTimestamp,
  owned,
  replaceBrowserOperation,
  sameBrowserOperation,
} from "./browserOperationStore";
export {
  BROWSER_LOCAL_REF_BASE,
  UNSYNCED_STATES,
  ATTENTION_STATES,
  browserDeviceKey,
  type BrowserActor,
  type BrowserOperationStatus,
  type SavedBrowserOperation,
  type BrowserQueueCounts,
} from "./browserOutboxHelpers";
export { isLegacyBrowserOperation } from "./browserOperationSeal";
export {
  browserOperationEditable,
  clearFinishedBrowserOperations,
  getBrowserOperation,
  listBrowserOperations,
  updateBrowserOperation,
} from "./browserOperationStore";

export function browserOperationStatus(state: BrowserOperationState): BrowserOperationStatus {
  if (state === "saved") return "saved-locally";
  if (state === "synced") return "synced";
  if (state === "discarded") return "discarded";
  if (ATTENTION_STATES.includes(state)) return "failed";
  return "pending-sync";
}

/** Duplicates and out-of-date scopes cannot consume a local reference. */
export async function saveBrowserOperation(
  actor: BrowserActor,
  kind: string,
  rawInput: unknown,
  now: number = Date.now(),
  guard?: () => void
): Promise<SavedBrowserOperation> {
  if (!validActor(actor)) throw offlineError("OFFLINE_ACTOR_REQUIRED");
  guard?.();
  const owner = { companyId: actor.companyId, userId: actor.userId };
  if (
    OFFLINE_POS_CASH_ENABLED &&
    !OFFLINE_MODE_ENABLED &&
    (kind !== OFFLINE_POS_SALE_KIND || !isOfflinePosCashInput(rawInput))
  ) {
    throw offlineError("OFFLINE_UNSAFE_PAYLOAD");
  }
  const { json, saleId } = browserOperationJson(kind, rawInput, owner.companyId);
  const write = defined(supportedOfflineKind(kind), "supported offline kind (validated by browserOperationJson)");
  const device = await browserDeviceKey(owner);
  const inputHash = await browserInputHash(device.fingerprintKey, kind, json);
  let localRef = device.nextLocalRef;
  const id = saleId ?? crypto.randomUUID();
  for (;;) {
    guard?.();
    if (!Number.isSafeInteger(localRef) || localRef <= BROWSER_LOCAL_REF_BASE || localRef >= 2_147_483_647) {
      throw offlineError("OFFLINE_LOCAL_REFS_EXHAUSTED");
    }
    const row: BrowserOperationRecord = {
      id,
      ...owner,
      deviceId: device.deviceId,
      kind,
      stream: write.stream,
      localRef,
      capturedAt: new Date(now).toISOString(),
      label: write.title,
      inputHash,
      sealed: "",
      iv: "",
      state: "saved",
      attempts: 0,
      nextAttemptAt: 0,
      lastError: null,
      conflictCode: null,
      conflictOverridable: false,
      overrideCode: null,
      cloudRef: null,
      outcome: null,
      createdAt: now,
      updatedAt: now,
      syncedAt: null,
    };
    const result = await appendBrowserOperation(await sealBrowserOperation(device.key, row, json), guard);
    if (result) {
      // Never report success from an unverified digest on disk.
      if (result.duplicate) {
        await openBrowserOperation(owner, result.record, { forDelivery: true });
        guard?.();
      }
      return result;
    }
    const current = await db.browserDeviceKeys.get(device.id);
    if (!current || current.deviceId !== device.deviceId) throw offlineError("OFFLINE_DEVICE_KEY_MISSING");
    localRef = current.nextLocalRef;
  }
}

/** Explicit recovery can read older ciphertext. Delivery requires authenticated metadata. */
export async function openBrowserOperation(
  actor: BrowserActor,
  record: BrowserOperationRecord,
  options: { forDelivery?: boolean } = {}
): Promise<Record<string, unknown>> {
  if (!owned(actor, record)) throw offlineError("OFFLINE_RECORD_NOT_YOURS");
  const row = { ...record };
  const device = await db.browserDeviceKeys.get(keyId(actor));
  if (!device) throw offlineError("OFFLINE_DEVICE_KEY_MISSING");
  return unsealBrowserOperation(device, row, options.forDelivery === true);
}

/** Keep the id and reference. Never re-seal unauthenticated metadata or overwrite a concurrent claim. */
export async function editBrowserOperation(
  actor: BrowserActor,
  id: string,
  rawInput: unknown,
  guard?: () => void,
  expected?: BrowserOperationRecord
): Promise<BrowserOperationRecord> {
  if (!validActor(actor)) throw offlineError("OFFLINE_ACTOR_REQUIRED");
  guard?.();
  const owner = { companyId: actor.companyId, userId: actor.userId };
  const record = await getBrowserOperation(owner, id);
  if (!record) throw offlineError("OFFLINE_RECORD_NOT_YOURS");
  if (expected && !sameBrowserOperation(record, expected)) throw offlineError("OFFLINE_RECORD_CHANGED");
  if (!browserOperationEditable(record)) throw offlineError("OFFLINE_RECORD_ALREADY_SENT");
  const { json, saleId } = browserOperationJson(record.kind, rawInput, owner.companyId);
  const device = await db.browserDeviceKeys.get(keyId(owner));
  if (!device?.fingerprintKey) throw offlineError("OFFLINE_DEVICE_KEY_MISSING");
  const original = await unsealBrowserOperation(device, record, false);
  if (record.kind === "pos.sale.v1" && original.clientSaleId !== saleId) {
    throw offlineError("OFFLINE_BROWSER_DIVERGENT_REPLAY");
  }
  const updated = await sealBrowserOperation(
    device.key,
    {
      ...record,
      label: defined(supportedOfflineKind(record.kind), "supported offline kind (validated by browserOperationJson)")
        .title,
      inputHash: await browserInputHash(device.fingerprintKey, record.kind, json),
      state: record.state === "saved" ? "saved" : "pending",
      nextAttemptAt: 0,
      lastError: null,
      conflictCode: null,
      conflictOverridable: false,
      overrideCode: null,
      updatedAt: nextTimestamp(record),
    },
    json
  );
  await replaceBrowserOperation(record, updated, guard);
  return updated;
}

export async function countBrowserOperations(actor: BrowserActor | null): Promise<BrowserQueueCounts> {
  const counts: BrowserQueueCounts = { savedLocally: 0, pendingSync: 0, synced: 0, failed: 0, conflicts: 0 };
  if (!actor) return counts;
  for (const row of await listBrowserOperations(actor)) {
    const status = browserOperationStatus(row.state);
    if (status === "saved-locally") counts.savedLocally += 1;
    else if (status === "pending-sync") counts.pendingSync += 1;
    else if (status === "synced") counts.synced += 1;
    else if (status === "failed") counts.failed += 1;
    if (row.state === "conflict") counts.conflicts += 1;
  }
  return counts;
}

/**
 * Recovery copy of every unsynced record for this user, decrypted, so the
 * person can re-enter them by hand if the device must be replaced. Only the
 * owner can produce it, on this device.
 */
export async function exportUnsyncedBrowserOperations(
  actor: BrowserActor
): Promise<
  Array<{ id: string; kind: string; label: string; capturedAt: string; state: string; input: Record<string, unknown> }>
> {
  const rows = (await listBrowserOperations(actor)).filter(
    (row) => UNSYNCED_STATES.includes(row.state) || ATTENTION_STATES.includes(row.state)
  );
  const out = [];
  for (const row of rows) {
    out.push({
      id: row.id,
      kind: row.kind,
      label: row.label,
      capturedAt: row.capturedAt,
      state: row.state,
      input: await openBrowserOperation(actor, row),
    });
  }
  return out;
}
