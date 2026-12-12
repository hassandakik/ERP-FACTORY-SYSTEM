/**
 * Standalone browser offline mode (Phase 13/15): what happens to a write when
 * the app already knows it has no connection.
 *
 * - A supported write (offlineCoverage.ts) is saved on this device in the
 *   encrypted queue, and the caller gets an `OfflineQueued` error: the global
 *   mutation handler shows "Saved offline", and forms do not treat it as a
 *   server-posted record. A second identical save within two minutes is
 *   recognised as a double click and saved once.
 * - Any other write is refused with an `OfflineUnavailable` error that says why
 *   it needs a connection. Nothing is queued for it.
 *
 * A write that was already on its way when the connection dropped is never
 * captured here: the cloud may have it, and a second copy would post twice.
 */
import { offlineError } from "./offlineError";
import { offlineAvailability, supportedOfflineWrite, type SupportedOfflineWrite } from "./offlineCoverage";
import { saveBrowserOperation, type BrowserActor } from "./browserOutbox";
import { prepareBrowserWrite, verifiedBrowserActor } from "./browserTransactionScope";
import { isKnownOffline } from "./connectivityState";
import { offlineWritesBlocked } from "./coldStartState";

export interface OfflineQueuedError extends Error {
  name: "OfflineQueued";
  description: string;
  operationId: string;
  duplicate: boolean;
  queueState: string;
}

export interface OfflineUnavailableError extends Error {
  name: "OfflineUnavailable";
  reason: string;
}

export function pathOf(url: string): string {
  try {
    return new URL(url, "http://local.invalid").pathname;
  } catch {
    return url.split("?")[0];
  }
}

export function offlineUnavailableError(method: string, url: string): OfflineUnavailableError {
  const availability = offlineAvailability(method, pathOf(url));
  // The reason is the user-facing text (offlineCoverage.ts); the panel shows it translated.
  const error = new Error(
    availability.reason ?? offlineError("OFFLINE_WRITE_NOT_AVAILABLE").message
  ) as OfflineUnavailableError;
  error.name = "OfflineUnavailable";
  error.reason = availability.reason ?? "";
  return error;
}

// Real forms carry optional undefined properties. Match JSON's omission of
// those fields without accepting custom serializers, coercing NaN or dropping files.
function formInput(value: unknown, depth = 0): unknown {
  if (depth > 20) throw offlineError("OFFLINE_UNSAFE_PAYLOAD");
  if (Array.isArray(value)) return value.map((item) => formInput(item, depth + 1));
  if (value === null || typeof value !== "object") return value;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) throw offlineError("OFFLINE_UNSAFE_PAYLOAD");
  return Object.fromEntries(Object.entries(value)
    .filter(([, entry]) => entry !== undefined)
    .map(([key, entry]) => [key, formInput(entry, depth + 1)]));
}

/** Save a supported write on this device; always throws (queued or refused). */
export async function captureOfflineWrite(
  actor: BrowserActor | null,
  method: string,
  url: string,
  data: unknown
): Promise<never> {
  if (offlineWritesBlocked()) throw offlineError("OFFLINE_COLD_START_READ_ONLY");
  // Match the exact registered relative endpoint. Do not strip target-company
  // parameters or turn a third-party URL into a local business operation.
  const write: SupportedOfflineWrite | null = supportedOfflineWrite(method, url);
  if (!write) throw offlineUnavailableError(method, url);
  if (!actor) throw offlineError("OFFLINE_ACTOR_NOT_PREPARED");
  const input = formInput(data);
  const guard = await prepareBrowserWrite(actor, write.kind, input);
  if (!isKnownOffline()) throw offlineError("OFFLINE_CONNECTION_CHANGED");
  const saved = await saveBrowserOperation(actor, write.kind, input, Date.now(), guard);
  window.dispatchEvent(new CustomEvent("erp:browser-sync-changed"));
  const error = new Error(
    saved.duplicate ? "OFFLINE_ALREADY_SAVED_ON_DEVICE" : "OFFLINE_SAVED_ON_DEVICE"
  ) as OfflineQueuedError;
  error.name = "OfflineQueued";
  error.description = `${write.title} · ${saved.record.id.slice(0, 8)}`;
  error.operationId = saved.record.id;
  error.duplicate = saved.duplicate;
  error.queueState = saved.record.state;
  throw error;
}

/** A stored company preference cannot establish who owns a transaction. */
export function offlineCaptureActor(signedInUser: unknown): BrowserActor | null {
  return verifiedBrowserActor(signedInUser);
}

/** `captureOfflineWrite` for the global request path (queryClient.ts). */
export function captureOfflineWriteForSignedInUser(
  signedInUser: unknown,
  method: string,
  url: string,
  data: unknown
): Promise<never> {
  return captureOfflineWrite(offlineCaptureActor(signedInUser), method, url, data);
}
