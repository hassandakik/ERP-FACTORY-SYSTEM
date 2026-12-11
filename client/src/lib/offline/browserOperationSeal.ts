import type { BrowserDeviceKey, BrowserOperationRecord } from "../db";
import { assertBrowserTransactionInput, BROWSER_RENT_RECEIPT_KIND } from "@shared/browserTransactionInput";
import { offlineError } from "./offlineError";
import { supportedOfflineKind } from "./offlineCoverage";
import { validateOfflinePayload } from "./operationContract";

const VERSION = "v2:";
const MAX_INPUT_BYTES = 512 * 1024;
const encoder = new TextEncoder();

function toBase64(bytes: ArrayBuffer | Uint8Array): string {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let text = "";
  for (let i = 0; i < view.length; i += 8192) text += String.fromCharCode(...view.subarray(i, i + 8192));
  return btoa(text);
}

function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const raw = atob(text);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export function isLegacyBrowserOperation(record: BrowserOperationRecord): boolean {
  return typeof record.sealed === "string" && !record.sealed.includes(":");
}

function validateJson(input: unknown): asserts input is Record<string, unknown> {
  if (!input || typeof input !== "object" || Array.isArray(input) || !validateOfflinePayload(input)) {
    throw offlineError("OFFLINE_UNSAFE_PAYLOAD");
  }
}

/** Snapshot synchronously. Caller-owned objects can change while WebCrypto is running. */
export function browserOperationJson(kind: string, input: unknown, companyId: number) {
  if (!supportedOfflineKind(kind)) throw offlineError("OFFLINE_WRITE_NOT_SUPPORTED");
  validateJson(input);
  // Only object keys are unordered. Preserve the order of every list, including lines.
  const json = JSON.stringify(input, (_key, value: unknown) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return value;
    const row = value as Record<string, unknown>;
    return Object.fromEntries(Object.keys(row).sort().map((key) => [key, row[key]]));
  });
  if (encoder.encode(json).byteLength > MAX_INPUT_BYTES) throw offlineError("OFFLINE_PAYLOAD_TOO_LARGE");
  const snapshot: unknown = JSON.parse(json);
  validateJson(snapshot);
  assertBrowserTransactionInput(kind, snapshot, companyId);
  const stableField = kind === "pos.sale.v1" ? "clientSaleId" : kind === BROWSER_RENT_RECEIPT_KIND ? "clientRequestId" : null;
  const stableId = stableField ? snapshot[stableField] : undefined;
  const saleId = typeof stableId === "string" ? stableId.toLowerCase() : undefined;
  if (saleId && stableField) snapshot[stableField] = saleId;
  return { json: saleId ? JSON.stringify(snapshot) : json, saleId };
}

/** A device-scoped MAC avoids a public, guessable digest of small payments or quantities. */
export async function browserInputHash(key: CryptoKey, kind: string, json: string): Promise<string> {
  return toBase64(await crypto.subtle.sign("HMAC", key, encoder.encode(kind + "\n" + json)));
}

function associatedData(row: BrowserOperationRecord) {
  return encoder.encode(JSON.stringify([
    "erp-browser-operation-v2", row.id, row.companyId, row.userId, row.deviceId, row.kind, row.stream,
    row.localRef, row.capturedAt, row.createdAt, row.inputHash, row.label,
  ]));
}

export async function sealBrowserOperation(
  key: CryptoKey,
  row: BrowserOperationRecord,
  json: string
): Promise<BrowserOperationRecord> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: associatedData(row) },
    key,
    encoder.encode(json)
  );
  return { ...row, sealed: VERSION + toBase64(sealed), iv: toBase64(iv) };
}

export async function unsealBrowserOperation(
  device: BrowserDeviceKey,
  row: BrowserOperationRecord,
  forDelivery: boolean
): Promise<Record<string, unknown>> {
  const legacy = isLegacyBrowserOperation(row);
  if (legacy && forDelivery) throw offlineError("OFFLINE_RECORD_LEGACY");
  if (
    device.deviceId !== row.deviceId || supportedOfflineKind(row.kind)?.stream !== row.stream ||
    (!legacy && !row.sealed.startsWith(VERSION))
  ) throw offlineError("OFFLINE_RECORD_UNREADABLE");
  const iv = fromBase64(row.iv);
  if (iv.length !== 12) throw offlineError("OFFLINE_RECORD_UNREADABLE");
  // A bad v2 envelope never retries with the old unauthenticated metadata format.
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv, ...(legacy ? {} : { additionalData: associatedData(row) }) },
    device.key,
    fromBase64(legacy ? row.sealed : row.sealed.slice(VERSION.length))
  );
  const json = new TextDecoder("utf-8", { fatal: true }).decode(plain);
  if (legacy) {
    // Old rows are readable for recovery only. Their identity was never sealed.
    const digest = await crypto.subtle.digest("SHA-256", encoder.encode(row.kind + "\n" + json));
    if (toBase64(digest) !== row.inputHash) throw offlineError("OFFLINE_RECORD_UNREADABLE");
  } else if (!device.fingerprintKey || await browserInputHash(device.fingerprintKey, row.kind, json) !== row.inputHash) {
    throw offlineError("OFFLINE_RECORD_UNREADABLE");
  }
  const input: unknown = JSON.parse(json);
  validateJson(input);
  if (forDelivery) {
    assertBrowserTransactionInput(row.kind, input, row.companyId);
    if ((row.kind === "pos.sale.v1" && input.clientSaleId !== undefined && input.clientSaleId !== row.id) ||
        (row.kind === BROWSER_RENT_RECEIPT_KIND && input.clientRequestId !== row.id)) {
      throw offlineError("OFFLINE_BROWSER_DIVERGENT_REPLAY");
    }
  }
  return input;
}
