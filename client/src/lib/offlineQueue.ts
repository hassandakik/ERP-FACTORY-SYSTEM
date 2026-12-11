import { OFFLINE_MODE_ENABLED } from "./featureFlags";
import {
  QUEUE_KEY,
  readQueue,
  writeQueue,
  queueSizeWarningCallbacks,
  type QueueItemStatus,
  type QueueItem,
  type SizeWarningCallback,
} from "./offlineQueueHelpers";
export { enqueueRequest, getDescriptionForRequest, type QueueItemStatus, type QueueItem } from "./offlineQueueHelpers";

const LAST_SYNCED_KEY = "erp_last_synced";

export function getQueue(): QueueItem[] {
  return readQueue();
}

export function updateItemStatus(id: string, status: QueueItemStatus, failReason?: string): void {
  const queue = readQueue().map((item) =>
    item.id === id ? { ...item, status, failReason: failReason ?? item.failReason } : item
  );
  writeQueue(queue);
}

export function removeFromQueue(id: string): void {
  writeQueue(readQueue().filter((item) => item.id !== id));
}

export function clearQueue(): void {
  localStorage.removeItem(QUEUE_KEY);
}

export function getLastSynced(): number | null {
  const raw = localStorage.getItem(LAST_SYNCED_KEY);
  return raw ? parseInt(raw, 10) : null;
}

export function setLastSynced(): void {
  localStorage.setItem(LAST_SYNCED_KEY, String(Date.now()));
}

/**
 * Financial repair, replay, undo and row-allocation requests are online-only.
 * Keep this deny-list ahead of the allow-list so a future broad SAFE_PATTERNS
 * entry cannot accidentally make a signed, expiring or lock-sensitive action
 * replay later from localStorage.
 */
const NEVER_QUEUE_PATTERNS: RegExp[] = [
  // Pressing scans have their own IndexedDB queue with immutable request IDs.
  /^\/api\/factory\/pressing-machines(?:\/|$)/,
  /^\/api\/factory\/raw-stock\/recalc(?:\/|$)/,
  /^\/api\/factory\/raw-stock\/\d+\/assign-to-bales$/,
  // Credential-bearing endpoints. A manager approval or a password change must be typed
  // again while online; replaying a stored secret hours later is both stale and unsafe.
  /^\/api\/pos\/retail\/discount-approvals$/,
  /^\/api\/factory\/(?:attendance|employee-attendance|staff-tracking)\/bulk$/,
  /^\/api\/auth\/(?:login|logout|change-password)$/,
  /^\/api\/user\/change-password$/,
];

/**
 * Payload keys that must never be persisted to localStorage. The queue only stores
 * JSON request bodies, so a defensive scan keeps a future allow-listed endpoint from
 * dropping a password, API token or card secret into clear-text browser storage.
 */
const SENSITIVE_PAYLOAD_KEY =
  /^(?:password|passwd|pwd|oldPassword|currentPassword|newPassword|confirmPassword|managerPassword|supervisorPassword|adminPassword|passwordHash|authorization|apiKey|apiToken|accessToken|refreshToken|clientSecret|secret|cvv|cardNumber|pin)$/i;

/**
 * True when a request payload carries credentials anywhere in its JSON shape.
 * The scan is depth-limited because request bodies are shallow by construction.
 */
export function containsSensitiveCredentials(value: unknown, depth = 0): boolean {
  if (depth > 6 || value === null || typeof value !== "object") return false;
  if (Array.isArray(value)) {
    return value.some((entry) => containsSensitiveCredentials(entry, depth + 1));
  }
  return Object.entries(value as Record<string, unknown>).some(
    ([key, entry]) => SENSITIVE_PAYLOAD_KEY.test(key) || containsSensitiveCredentials(entry, depth + 1)
  );
}

const SAFE_PATTERNS: Array<{ method: string; pattern: RegExp }> = [
  { method: "POST", pattern: /^\/api\/auth\/set-company$/ },
  { method: "POST", pattern: /^\/api\/customers$/ },
  { method: "PUT", pattern: /^\/api\/customers\/\d+$/ },
  { method: "PATCH", pattern: /^\/api\/suppliers\/\d+$/ },
  { method: "DELETE", pattern: /^\/api\/suppliers\/\d+$/ },
  { method: "PATCH", pattern: /^\/api\/purchase-orders\/\d+$/ },
  { method: "DELETE", pattern: /^\/api\/purchase-orders\/\d+$/ },
  { method: "PUT", pattern: /^\/api\/vouchers\/\d+\/with-entries$/ },
  { method: "PATCH", pattern: /^\/api\/vouchers\/\d+$/ },
  { method: "DELETE", pattern: /^\/api\/vouchers\/\d+$/ },
  { method: "POST", pattern: /^\/api\/vouchers\/\d+\/finalize$/ },
  { method: "POST", pattern: /^\/api\/inventory\/quick-adjust$/ },
  { method: "POST", pattern: /^\/api\/pos\/sales$/ },
  { method: "POST", pattern: /^\/api\/pos\/drafts$/ },
  { method: "PATCH", pattern: /^\/api\/pos\/drafts\/\d+$/ },
  { method: "DELETE", pattern: /^\/api\/pos\/drafts\/\d+$/ },
  { method: "POST", pattern: /^\/api\/pos\/customers$/ },
  { method: "POST", pattern: /^\/api\/vouchers$/ },
  { method: "POST", pattern: /^\/api\/vouchers\/payment-receipt$/ },
  { method: "POST", pattern: /^\/api\/vouchers\/journal$/ },
  { method: "PATCH", pattern: /^\/api\/vouchers\/\d+\/payment-receipt$/ },
  { method: "PATCH", pattern: /^\/api\/vouchers\/\d+\/journal$/ },
  { method: "PATCH", pattern: /^\/api\/vouchers\/\d+\/sales$/ },
  { method: "PUT", pattern: /^\/api\/vouchers\/\d+\/sales$/ },
  { method: "POST", pattern: /^\/api\/factory\/stock-entry$/ },
  { method: "POST", pattern: /^\/api\/factory\/stock-entry\/remove$/ },
  { method: "POST", pattern: /^\/api\/factory\/stock-entry\/remove-by-product$/ },
  { method: "POST", pattern: /^\/api\/factory\/bale-products$/ },
  { method: "PATCH", pattern: /^\/api\/factory\/bale-products\/\d+$/ },
  { method: "DELETE", pattern: /^\/api\/factory\/bale-products\/\d+$/ },
  { method: "POST", pattern: /^\/api\/factory\/bale-products\/\d+\/cascade-update$/ },
  { method: "PATCH", pattern: /^\/api\/factory\/bales\/\d+\/assign-worker$/ },
  { method: "POST", pattern: /^\/api\/factory\/customer-orders-loading$/ },
  { method: "POST", pattern: /^\/api\/factory\/customer-orders\/\d+\/bales$/ },
  { method: "DELETE", pattern: /^\/api\/factory\/customer-orders\/\d+\/bales\/\d+$/ },
  { method: "POST", pattern: /^\/api\/factory\/customer-orders\/\d+\/finalize-loading$/ },
  { method: "POST", pattern: /^\/api\/factory\/vouchers$/ },
  { method: "POST", pattern: /^\/api\/factory\/vouchers\/payment-receipt$/ },
  { method: "POST", pattern: /^\/api\/factory\/vouchers\/journal$/ },
  { method: "PATCH", pattern: /^\/api\/factory\/vouchers\/\d+\/payment-receipt$/ },
  { method: "PATCH", pattern: /^\/api\/factory\/vouchers\/\d+\/journal$/ },
  { method: "POST", pattern: /^\/api\/factory\/mix-batches$/ },
  { method: "POST", pattern: /^\/api\/factory\/mix-batches\/\d+\/assign-bales$/ },
  { method: "PATCH", pattern: /^\/api\/factory\/mix-batches\/\d+$/ },
  { method: "DELETE", pattern: /^\/api\/factory\/mix-batches\/\d+$/ },
  { method: "POST", pattern: /^\/api\/factory\/daybook$/ },
  { method: "PUT", pattern: /^\/api\/factory\/daybook\/\d+$/ },
  { method: "DELETE", pattern: /^\/api\/factory\/daybook\/entry\/\d+\/void$/ },
  { method: "POST", pattern: /^\/api\/factory\/categories$/ },
  { method: "PATCH", pattern: /^\/api\/factory\/categories\/\d+$/ },
  { method: "DELETE", pattern: /^\/api\/factory\/categories\/\d+$/ },
  { method: "POST", pattern: /^\/api\/factory\/suppliers$/ },
  { method: "PATCH", pattern: /^\/api\/factory\/suppliers\/\d+$/ },
  { method: "DELETE", pattern: /^\/api\/factory\/suppliers\/\d+$/ },
  { method: "DELETE", pattern: /^\/api\/factory\/suppliers\/\d+\/permanent$/ },
  { method: "PATCH", pattern: /^\/api\/factory\/suppliers\/\d+\/opening-balance$/ },
  { method: "POST", pattern: /^\/api\/factory\/supplier-payments$/ },
  { method: "DELETE", pattern: /^\/api\/factory\/supplier-payments\/\d+$/ },
  { method: "POST", pattern: /^\/api\/factory\/supplier-fx-transfers$/ },
  { method: "DELETE", pattern: /^\/api\/factory\/supplier-fx-transfers\/\d+$/ },
  { method: "POST", pattern: /^\/api\/factory\/raw-stock\/opening-balance$/ },
  { method: "PATCH", pattern: /^\/api\/factory\/raw-stock\/opening-balance\/\d+$/ },
  { method: "DELETE", pattern: /^\/api\/factory\/raw-stock\/opening-balance\/\d+$/ },
  { method: "POST", pattern: /^\/api\/factory\/containers$/ },
  { method: "PATCH", pattern: /^\/api\/factory\/containers\/\d+$/ },
  { method: "DELETE", pattern: /^\/api\/factory\/containers\/\d+$/ },
  { method: "POST", pattern: /^\/api\/factory\/containers\/\d+\/other-charges\/sync$/ },
  { method: "POST", pattern: /^\/api\/factory\/containers\/\d+\/reverse-offload$/ },
  { method: "POST", pattern: /^\/api\/factory\/containers\/import-excel$/ },
  { method: "POST", pattern: /^\/api\/factory\/attendance\/bulk$/ },
  { method: "POST", pattern: /^\/api\/factory\/waste$/ },
  { method: "DELETE", pattern: /^\/api\/factory\/waste\/\d+$/ },
  { method: "POST", pattern: /^\/api\/factory\/workers$/ },
  { method: "PATCH", pattern: /^\/api\/factory\/workers\/\d+$/ },
  { method: "POST", pattern: /^\/api\/factory\/workers\/\d+\/advances$/ },
  { method: "POST", pattern: /^\/api\/factory\/advances\/\d+\/repayments$/ },
  { method: "POST", pattern: /^\/api\/factory\/advances\/bulk$/ },
  { method: "DELETE", pattern: /^\/api\/factory\/advances\/\d+$/ },
  { method: "DELETE", pattern: /^\/api\/factory\/workers\/\d+\/documents\/\d+$/ },
  { method: "POST", pattern: /^\/api\/factory\/employees$/ },
  { method: "PATCH", pattern: /^\/api\/factory\/employees\/\d+$/ },
  { method: "POST", pattern: /^\/api\/factory\/employees\/\d+\/deposit$/ },
  { method: "POST", pattern: /^\/api\/factory\/employees\/\d+\/withdraw$/ },
  { method: "POST", pattern: /^\/api\/factory\/customers$/ },
  { method: "PATCH", pattern: /^\/api\/factory\/customers\/\d+$/ },
  { method: "PUT", pattern: /^\/api\/factory\/customers\/\d+$/ },
  { method: "DELETE", pattern: /^\/api\/factory\/customers\/\d+$/ },
  { method: "POST", pattern: /^\/api\/factory\/customer-proformas$/ },
  { method: "POST", pattern: /^\/api\/factory\/customer-proformas\/bulk$/ },
  { method: "PUT", pattern: /^\/api\/factory\/customer-proformas\/\d+$/ },
  { method: "PUT", pattern: /^\/api\/factory\/customer-proformas\/\d+\/replace-lines$/ },
  { method: "POST", pattern: /^\/api\/factory\/customer-proformas\/\d+\/apply-catalog-prices$/ },
  { method: "DELETE", pattern: /^\/api\/factory\/customer-proformas\/\d+$/ },
  { method: "POST", pattern: /^\/api\/factory\/customer-proforma-lines$/ },
  { method: "PUT", pattern: /^\/api\/factory\/customer-proforma-lines\/\d+$/ },
  { method: "DELETE", pattern: /^\/api\/factory\/customer-proforma-lines\/\d+$/ },
  { method: "POST", pattern: /^\/api\/factory\/alerts$/ },
  { method: "PATCH", pattern: /^\/api\/factory\/alerts\/\d+$/ },
  { method: "DELETE", pattern: /^\/api\/factory\/alerts\/\d+$/ },
  { method: "PATCH", pattern: /^\/api\/factory\/payroll\/\d+$/ },
  { method: "POST", pattern: /^\/api\/factory\/payroll\/\d+\/undo$/ },
  { method: "PATCH", pattern: /^\/api\/factory\/payrolls\/\d+\/mark-paid$/ },
  { method: "POST", pattern: /^\/api\/factory\/payrolls\/mark-paid-bulk$/ },
  { method: "POST", pattern: /^\/api\/stock-adjustments$/ },
  { method: "PUT", pattern: /^\/api\/stock-adjustments\/\d+$/ },
  { method: "POST", pattern: /^\/api\/stock-transfers$/ },
  { method: "PUT", pattern: /^\/api\/stock-transfers\/\d+$/ },
  { method: "POST", pattern: /^\/api\/bale-label-prints$/ },
  { method: "POST", pattern: /^\/api\/bale-transfers$/ },
  { method: "PATCH", pattern: /^\/api\/containers\/\d+\/number$/ },
  { method: "PATCH", pattern: /^\/api\/containers\/\d+\/tracking$/ },
  { method: "DELETE", pattern: /^\/api\/containers\/\d+$/ },
  { method: "POST", pattern: /^\/api\/containers\/\d+\/reverse-offload$/ },
  { method: "POST", pattern: /^\/api\/containers\/\d+\/loaded-items$/ },
  { method: "PATCH", pattern: /^\/api\/container-loaded-items\/\d+$/ },
  { method: "DELETE", pattern: /^\/api\/container-loaded-items\/\d+$/ },
  { method: "POST", pattern: /^\/api\/containers\/\d+\/import-loaded-items$/ },
  { method: "POST", pattern: /^\/api\/container-sales$/ },
  { method: "DELETE", pattern: /^\/api\/factory\/containers\/\d+\/documents\/\d+$/ },
  { method: "POST", pattern: /^\/api\/factory\/containers\/\d+\/freight$/ },
  { method: "DELETE", pattern: /^\/api\/factory\/containers\/\d+\/freight\/\d+$/ },
  { method: "POST", pattern: /^\/api\/factory\/freight\/\d+\/payments$/ },
  { method: "DELETE", pattern: /^\/api\/factory\/freight\/\d+\/payments\/\d+$/ },
  { method: "POST", pattern: /^\/api\/suppliers\/\d+\/proformas$/ },
  { method: "DELETE", pattern: /^\/api\/suppliers\/\d+\/proformas\/\d+$/ },
  { method: "POST", pattern: /^\/api\/suppliers\/\d+\/proformas\/\d+\/lines$/ },
  { method: "PATCH", pattern: /^\/api\/supplier-proforma-lines\/\d+$/ },
  { method: "DELETE", pattern: /^\/api\/supplier-proforma-lines\/\d+$/ },
  { method: "POST", pattern: /^\/api\/suppliers\/\d+\/proformas\/\d+\/import-lines$/ },
  { method: "POST", pattern: /^\/api\/pending-barcodes$/ },
  { method: "DELETE", pattern: /^\/api\/pending-barcodes\/\d+$/ },
  { method: "PATCH", pattern: /^\/api\/pending-barcodes\/mark-printed$/ },
  { method: "POST", pattern: /^\/api\/stock-items\/bulk-delete$/ },
  { method: "POST", pattern: /^\/api\/stock-items\/bulk-update-uom$/ },
  { method: "DELETE", pattern: /^\/api\/locations\/\d+$/ },
  { method: "POST", pattern: /^\/api\/stock-group-archives$/ },
  { method: "POST", pattern: /^\/api\/factory\/waste-dispatch\/submit$/ },
  { method: "POST", pattern: /^\/api\/factory\/pressing\/create-multi$/ },
  { method: "POST", pattern: /^\/api\/spreadsheets$/ },
  { method: "PATCH", pattern: /^\/api\/spreadsheets\/\d+$/ },
  { method: "DELETE", pattern: /^\/api\/spreadsheets\/\d+$/ },
  { method: "POST", pattern: /^\/api\/live-spreadsheets$/ },
  { method: "PATCH", pattern: /^\/api\/live-spreadsheets\/\d+$/ },
  { method: "DELETE", pattern: /^\/api\/live-spreadsheets\/\d+$/ },
  { method: "POST", pattern: /^\/api\/deleted-items\/\w+\/\d+\/restore$/ },
  { method: "DELETE", pattern: /^\/api\/deleted-items\/\w+\/\d+\/permanent$/ },
];

export function isSafeToQueue(method: string, url: string): boolean {
  // The old SAFE_PATTERNS list described convenience caching, not exactly-once
  // LAN -> cloud business replay. It MUST NOT advertise safety under Phase 9.
  if (OFFLINE_MODE_ENABLED) return false;
  const path = url.split("?", 1)[0];
  if (NEVER_QUEUE_PATTERNS.some((pattern) => pattern.test(path))) return false;
  return SAFE_PATTERNS.some((p) => p.method === method.toUpperCase() && p.pattern.test(path));
}

export function onQueueSizeWarning(cb: SizeWarningCallback): () => void {
  queueSizeWarningCallbacks.push(cb);
  return () => {
    const idx = queueSizeWarningCallbacks.indexOf(cb);
    if (idx !== -1) queueSizeWarningCallbacks.splice(idx, 1);
  };
}
