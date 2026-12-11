/** A fail-closed, versioned contract for Phase 1 offline writes. */
export type OfflineOutcome = "acknowledged" | "paused" | "retry" | "conflict" | "rejected";
export type OfflineOperationState = "pending" | "sending" | "acknowledged" | "conflict" | "rejected" | "needs_review";

export type OfflineMode = "erp" | "factory" | "pos" | "properties";

export interface OfflineActor {
  companyId: number;
  userId: string;
}

export interface OfflineOperation extends OfflineActor {
  id: string;
  schemaVersion: 1;
  deviceId: string;
  mode: OfflineMode;
  entityType: string;
  method: string;
  url: string;
  payload: string;
  clientDate: string;
  dependencies: string[];
  createdAt: number;
  updatedAt: number;
  state: OfflineOperationState;
  attempts: number;
  nextAttemptAt: number;
  leaseOwner: string | null;
  leaseUntil: number;
  lastError: string | null;
  response: string | null;
  acknowledgedAt: number | null;
}

/**
 * Each entry must be proven idempotent on the server inside the transaction
 * committing the business write. The voucher-with-entries route already
 * builds the central posting identity from X-Idempotency-Key.
 * No generic inventory or factory writes are approved by this list.
 */
export function isAutoReplayAllowed(method: string, url: string): boolean {
  return method.toUpperCase() === "POST" && url === "/api/vouchers/with-entries";
}

/**
 * Phase 9: match the LAN's narrow Phase 8 capture contract BEFORE storing an
 * offline request. Unsupported attachments, party/stock fields or unbalanced
 * entries must not poison the durable queue and block later valid writes.
 * The server remains authoritative and revalidates independently.
 */
const OFFLINE_JOURNAL_HEADER = new Set([
  "voucherType",
  "voucherDate",
  "currency",
  "optional",
  "voucherNumber",
  "description",
  "exchangeRate",
  "locationId",
  "effectiveDate",
]);
const OFFLINE_JOURNAL_LINE = new Set(["ledgerAccountId", "debitAmount", "creditAmount", "narration"]);
const OFFLINE_JOURNAL_TOP = new Set(["voucher", "entries", "clientRequestId"]);
const OFFLINE_JOURNAL_MONEY = /^(?:0|[1-9][0-9]{0,14})(?:\.[0-9]{1,2})?$/;

function offlineJournalCents(value: unknown): bigint | null {
  const text = String(value ?? "0");
  if (!OFFLINE_JOURNAL_MONEY.test(text)) return null;
  const [whole, fractional = ""] = text.split(".");
  return BigInt(whole) * 100n + BigInt((fractional + "00").slice(0, 2));
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function hasOnlyKeys(record: Record<string, unknown>, allowed: Set<string>): boolean {
  return !Object.keys(record).some((key) => !allowed.has(key));
}

function isAcceptableClientRequestId(value: unknown): boolean {
  return (
    value === undefined ||
    (typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value))
  );
}

/** A real yyyy-mm-dd calendar date (no 2024-02-30). */
function isOfflineCalendarDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsedDate = new Date(value + "T00:00:00Z");
  return Number.isFinite(parsedDate.getTime()) && parsedDate.toISOString().slice(0, 10) === value;
}

/** A USD journal header with a real calendar date and no location, effective date or optional flag. */
function isVettedOfflineVoucherHeader(voucher: Record<string, unknown>): boolean {
  return (
    hasOnlyKeys(voucher, OFFLINE_JOURNAL_HEADER) &&
    voucher.voucherType === "Journal" &&
    voucher.optional !== true &&
    String(voucher.currency ?? "USD") === "USD" &&
    voucher.locationId == null &&
    voucher.effectiveDate == null &&
    isOfflineCalendarDate(voucher.voucherDate)
  );
}

/** Each line debits or credits (never both) a real ledger account; the journal must balance. */
function isBalancedOfflineJournal(entries: unknown[]): boolean {
  let debits = 0n;
  let credits = 0n;
  for (const entry of entries) {
    if (!isPlainRecord(entry)) return false;
    const row = entry;
    if (!hasOnlyKeys(row, OFFLINE_JOURNAL_LINE)) return false;
    const account = Number(row.ledgerAccountId);
    if (!Number.isSafeInteger(account) || account <= 0) return false;
    const debit = offlineJournalCents(row.debitAmount);
    const credit = offlineJournalCents(row.creditAmount);
    if (debit === null || credit === null || (debit === 0n) === (credit === 0n)) return false;
    debits += debit;
    credits += credit;
  }
  return debits > 0n && debits === credits;
}

export function isVettedOfflineVoucherPayload(input: unknown): boolean {
  if (!isPlainRecord(input)) return false;
  const data = input;
  if (!hasOnlyKeys(data, OFFLINE_JOURNAL_TOP)) return false;
  if (!isAcceptableClientRequestId(data.clientRequestId)) return false;
  if (!isPlainRecord(data.voucher)) return false;
  if (!isVettedOfflineVoucherHeader(data.voucher)) return false;
  if (!Array.isArray(data.entries) || data.entries.length < 2 || data.entries.length > 100) return false;
  return isBalancedOfflineJournal(data.entries);
}

function parseJsonPair(first: string, second: string): [unknown, unknown] | null {
  try {
    return [JSON.parse(first), JSON.parse(second)];
  } catch {
    return null;
  }
}

/** Order-independent `account:debit:credit` keys of journal lines, or null for a malformed line. */
function journalLineSignatures(entries: unknown[]): string[] | null {
  const result: string[] = [];
  for (const line of entries) {
    if (!isPlainRecord(line)) return null;
    const row = line;
    const id = Number(row.ledgerAccountId);
    const debit = offlineJournalCents(row.debitAmount);
    const credit = offlineJournalCents(row.creditAmount);
    if (!Number.isSafeInteger(id) || id <= 0 || debit === null || credit === null) return null;
    result.push(`${id}:${debit}:${credit}`);
  }
  return result.sort();
}

/** The receipt carries this operation's ID and tenant, and a real posted voucher ID. */
function receiptEchoesOperation(
  operation: Pick<OfflineOperation, "id" | "companyId">,
  original: Record<string, unknown>,
  receipt: Record<string, unknown>,
  voucher: Record<string, unknown>
): boolean {
  return (
    receipt.clientRequestId === operation.id &&
    original.clientRequestId === operation.id &&
    voucher.companyId === operation.companyId &&
    typeof voucher.id === "number" &&
    Number.isSafeInteger(voucher.id) &&
    voucher.id > 0
  );
}

/** The posted voucher is the requested USD journal: same date and number of lines. */
function receiptMatchesJournal(
  original: Record<string, unknown>,
  receipt: Record<string, unknown>,
  voucher: Record<string, unknown>
): boolean {
  const requested = original.voucher as Record<string, unknown>;
  const date = typeof voucher.voucherDate === "string" ? voucher.voucherDate : null;
  return (
    voucher.voucherType === "Journal" &&
    String(voucher.currency ?? "USD") === "USD" &&
    !!date &&
    date.slice(0, 10) === requested.voucherDate &&
    Array.isArray(receipt.entries) &&
    receipt.entries.length === (original.entries as unknown[]).length
  );
}

/**
 * A 2xx alone is not an accepted posting receipt: proxies, wrong-company
 * sessions and legacy fallbacks may return unrelated JSON. The receipt must
 * echo the exact immutable operation ID, tenant and ledger journal shape.
 * A mismatch is ambiguous (the server might have committed), so callers
 * quarantine rather than automatically retry the same money movement.
 */
export function matchesOfflineVoucherAcknowledgement(
  operation: Pick<OfflineOperation, "id" | "companyId" | "payload">,
  responseText: string
): boolean {
  const parsed = parseJsonPair(operation.payload, responseText);
  if (!parsed) return false;
  const [source, received] = parsed;
  if (!isVettedOfflineVoucherPayload(source) || !isPlainRecord(source) || !isPlainRecord(received)) return false;
  const original = source;
  const receipt = received;
  const posted = receipt.voucher;
  if (!isPlainRecord(posted)) return false;
  if (!receiptEchoesOperation(operation, original, receipt, posted)) return false;
  if (!receiptMatchesJournal(original, receipt, posted)) return false;

  const left = journalLineSignatures(original.entries as unknown[]);
  const right = journalLineSignatures(receipt.entries as unknown[]);
  return !!left && !!right && left.every((key, index) => key === right[index]);
}

const SENSITIVE_KEY =
  /^(?:password|passwd|pwd|oldPassword|currentPassword|newPassword|confirmPassword|managerPassword|supervisorPassword|passwordHash|authorization|apiKey|apiToken|accessToken|refreshToken|clientSecret|secret|cvv|cardNumber|pin)$/i;

/** Only plain JSON, free from credentials or non-serializable values, may enter the outbox. */
export function validateOfflinePayload(value: unknown, depth = 0): boolean {
  if (depth > 20) return false;
  if (value === null || typeof value === "string" || typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (Array.isArray(value)) {
    return value.length <= 10000 && value.every((item) => validateOfflinePayload(item, depth + 1));
  }
  if (typeof value !== "object") return false;
  return validateOfflinePayloadObject(value as Record<string, unknown>, depth);
}

/** Plain objects only (no class instances), with no credential-like keys anywhere. */
function validateOfflinePayloadObject(obj: Record<string, unknown>, depth: number): boolean {
  if (Object.getPrototypeOf(obj) !== Object.prototype && Object.getPrototypeOf(obj) !== null) return false;
  return Object.entries(obj).every(
    ([key, entry]) => !SENSITIVE_KEY.test(key) && validateOfflinePayload(entry, depth + 1)
  );
}

export function classifyOfflineResponse(status: number): OfflineOutcome {
  if (status >= 200 && status < 300) return "acknowledged";
  if (status === 401) return "paused";
  if (status === 409) return "conflict";
  if (status === 408 || status === 429 || status >= 500) return "retry";
  return "rejected";
}

export function offlineRetryDelay(attempts: number): number {
  return Math.min(3000 * 2 ** Math.min(Math.max(0, attempts - 1), 20), 300000);
}

export function isValidOfflineActor(actor: OfflineActor): boolean {
  return Number.isSafeInteger(actor.companyId) && actor.companyId > 0 && actor.userId.trim().length > 0;
}
