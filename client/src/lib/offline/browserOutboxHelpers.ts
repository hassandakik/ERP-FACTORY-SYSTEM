// Extracted from ./browserOutbox.ts
import { db, type BrowserDeviceKey, type BrowserOperationRecord, type BrowserOperationState } from "../db";
import { offlineError } from "./offlineError";

export interface BrowserActor {
  companyId: number;
  userId: string;
}

export const BROWSER_LOCAL_REF_BASE = 1_000_000_000;

/** States the user sees as "saved on this device, not yet in the cloud". */
export const UNSYNCED_STATES: readonly BrowserOperationState[] = ["saved", "pending", "sending", "waiting"];

/** States that need the user's decision. */
export const ATTENTION_STATES: readonly BrowserOperationState[] = ["conflict", "rejected", "needs_review"];

export type BrowserOperationStatus = "saved-locally" | "pending-sync" | "synced" | "failed" | "discarded";

export function validActor(actor: BrowserActor | null | undefined): actor is BrowserActor {
  return !!actor && Number.isSafeInteger(actor.companyId) && actor.companyId > 0 &&
    typeof actor.userId === "string" && actor.userId.length > 0 && actor.userId === actor.userId.trim();
}

export function keyId(actor: BrowserActor): string {
  return `${actor.companyId}:${actor.userId}`;
}

type DeviceWithFingerprint = BrowserDeviceKey & { fingerprintKey: CryptoKey };

/** Keep the existing AES key and reference sequence when upgrading an older device. */
export async function browserDeviceKey(actor: BrowserActor): Promise<DeviceWithFingerprint> {
  if (!validActor(actor)) throw offlineError("OFFLINE_ACTOR_REQUIRED");
  const id = keyId(actor);
  const existing = await db.browserDeviceKeys.get(id);
  if (existing?.fingerprintKey) return { ...existing, fingerprintKey: existing.fingerprintKey };
  // WebCrypto work runs outside Dexie transactions. A competing tab may win.
  const [key, fingerprintKey] = await Promise.all([
    existing?.key ?? crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]),
    crypto.subtle.generateKey({ name: "HMAC", hash: "SHA-256", length: 256 }, false, ["sign"]),
  ]);
  return db.transaction("rw", db.browserDeviceKeys, async () => {
    const current = await db.browserDeviceKeys.get(id);
    if (current?.fingerprintKey) return { ...current, fingerprintKey: current.fingerprintKey };
    if (existing && !current) throw offlineError("OFFLINE_DEVICE_KEY_MISSING");
    const device: DeviceWithFingerprint = current
      ? { ...current, fingerprintKey }
      : { id, key, fingerprintKey, deviceId: crypto.randomUUID(), nextLocalRef: BROWSER_LOCAL_REF_BASE + 1 };
    await db.browserDeviceKeys.put(device);
    return device;
  });
}

export interface SavedBrowserOperation {
  record: BrowserOperationRecord;
  /** True when the same entry was already saved moments ago (a double click). */
  duplicate: boolean;
}

export interface BrowserQueueCounts {
  savedLocally: number;
  pendingSync: number;
  synced: number;
  failed: number;
  conflicts: number;
}
