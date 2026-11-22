/**
 * Full offline mode (Phase D4): typed, immutable evidence for a Credit or Debit
 * Note created offline on a PC (POST /api/credit-notes). The evidence is the
 * note's inputs as entered and the PC's own id for its voucher; the cloud
 * creates the note through the same service as the live route
 * (server/services/inventory/creditNoteCreate.ts), once. A stock item or cash
 * ledger the PC made itself is translated first; one the cloud does not have
 * yet makes the note wait.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DECIMAL = /^(?:0|[1-9][0-9]{0,14})(?:\.[0-9]{1,6})?$/;
const RATE = /^(?:0|[1-9][0-9]{0,11})(?:\.[0-9]{1,12})?$/;
const CURRENCY = /^[A-Z]{3}$/;
const MAX_REF = 2147483647;

export const PHASE9_CREDIT_NOTE_CREATE_KIND = "credit-note.create.v1";

const FIELDS = Object.freeze(
  ["actorUserId", "actorUsername", "companyId", "localVoucherId", "note", "requestId"].sort()
);
const NOTE_FIELDS = Object.freeze(
  [
    "cashAccountId",
    "cashAccountType",
    "currency",
    "description",
    "exchangeRate",
    "items",
    "noteType",
    "voucherDate",
  ].sort()
);
const ITEM_FIELDS = Object.freeze(
  ["inventoryCost", "locationId", "originalCurrencyRate", "quantity", "refundRate", "stockItemId"].sort()
);

export class Phase9CreditNoteRefusal extends Error {
  constructor(code) {
    super(code);
    this.name = "Phase9CreditNoteRefusal";
  }
}

const ref = (value) => Number.isSafeInteger(value) && value > 0 && value <= MAX_REF;
const text = (value, max) => typeof value === "string" && value.trim().length >= 1 && value.length <= max;
const decimal = (value) => typeof value === "string" && DECIMAL.test(value);
const plainObject = (value) => !!value && typeof value === "object" && !Array.isArray(value);
const keys = (value, list) => plainObject(value) && Object.keys(value).sort().join(",") === list.join(",");

function validDay(date) {
  if (typeof date !== "string" || !DAY.test(date)) return false;
  const value = new Date(date + "T00:00:00.000Z");
  return Number.isFinite(value.getTime()) && value.toISOString().slice(0, 10) === date;
}

function refuse() {
  throw new Phase9CreditNoteRefusal("PHASE9_CREDIT_NOTE_EVIDENCE_INVALID");
}

/** The canonical evidence of a Credit or Debit Note created on a PC, or Phase9CreditNoteRefusal. */
export function phase9CreditNoteCreateEnvelope(evidence) {
  const n = evidence?.note;
  if (
    !keys(evidence, FIELDS) ||
    !ref(evidence.companyId) ||
    !ref(evidence.localVoucherId) ||
    !text(evidence.actorUserId, 255) ||
    !text(evidence.actorUsername, 255) ||
    typeof evidence.requestId !== "string" ||
    !UUID.test(evidence.requestId) ||
    !keys(n, NOTE_FIELDS) ||
    (n.noteType !== "Credit Note" && n.noteType !== "Debit Note") ||
    !validDay(n.voucherDate) ||
    !ref(n.cashAccountId) ||
    (n.cashAccountType !== "ledger" && n.cashAccountType !== "bank") ||
    (n.description !== null && !text(n.description, 2000)) ||
    (n.currency !== null && (typeof n.currency !== "string" || !CURRENCY.test(n.currency))) ||
    (n.exchangeRate !== null && (typeof n.exchangeRate !== "string" || !RATE.test(n.exchangeRate))) ||
    !Array.isArray(n.items) ||
    n.items.length < 1 ||
    n.items.length > 500
  ) {
    refuse();
  }
  const items = n.items.map((item) => {
    if (
      !keys(item, ITEM_FIELDS) ||
      !ref(item.stockItemId) ||
      !ref(item.locationId) ||
      !decimal(item.quantity) ||
      Number(item.quantity) <= 0 ||
      !decimal(item.refundRate) ||
      !decimal(item.inventoryCost) ||
      (item.originalCurrencyRate !== null && !decimal(item.originalCurrencyRate))
    ) {
      refuse();
    }
    return Object.fromEntries(ITEM_FIELDS.map((field) => [field, item[field]]));
  });
  return {
    kind: PHASE9_CREDIT_NOTE_CREATE_KIND,
    requestId: evidence.requestId,
    companyId: evidence.companyId,
    actorUserId: evidence.actorUserId,
    actorUsername: evidence.actorUsername,
    localVoucherId: evidence.localVoucherId,
    note: { ...Object.fromEntries(NOTE_FIELDS.filter((f) => f !== "items").map((f) => [f, n[f]])), items },
  };
}
