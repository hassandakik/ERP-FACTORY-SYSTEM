/**
 * Full offline mode (Phase D1b, owner decision 2026-11-21): typed, immutable
 * evidence for a container Purchase voucher edited offline on a PC
 * (PATCH /api/vouchers/:id/purchase). Such an edit also changes the voucher's
 * purchase order (its lines and total) and container totals.
 *
 * The edit carries the new inputs as entered, the date the PC made it (for the
 * Manager rule "only today's vouchers") and the SHA-256 of the voucher and its
 * purchase order as the PC saw them. The cloud applies it only while both are
 * still that, else it is held (PHASE9_PURCHASE_CHANGED) for an Admin or
 * Developer. Only a purchase voucher the cloud already has can be edited.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DECIMAL = /^(?:0|[1-9][0-9]{0,14})(?:\.[0-9]{1,6})?$/;
const SHA256 = /^[0-9a-f]{64}$/;
const MAX_REF = 2147483647;
const PC_ID_BASE = 1_000_000_000;

export const PHASE9_PURCHASE_EDIT_KIND = "voucher.purchase-edit.v1";
export const PHASE9_PURCHASE_CHANGED_CONFLICT = "PHASE9_PURCHASE_CHANGED";

const FIELDS = Object.freeze(
  ["actorUserId", "actorUsername", "beforeSha256", "companyId", "editedOn", "purchase", "requestId", "voucherId"].sort()
);
const PURCHASE_FIELDS = Object.freeze(["description", "items", "voucherDate"].sort());
const ITEM_FIELDS = Object.freeze(["itemName", "quantity", "rate", "stockItemId"].sort());

export class Phase9PurchaseEditRefusal extends Error {
  constructor(code) {
    super(code);
    this.name = "Phase9PurchaseEditRefusal";
  }
}

const ref = (value) => Number.isSafeInteger(value) && value > 0 && value <= MAX_REF;
const text = (value, max) => typeof value === "string" && value.length >= 1 && value.length <= max;
const plainObject = (value) => !!value && typeof value === "object" && !Array.isArray(value);
const keys = (value, list) => plainObject(value) && Object.keys(value).sort().join(",") === list.join(",");

function validDay(date) {
  if (typeof date !== "string" || !DAY.test(date)) return false;
  const value = new Date(date + "T00:00:00.000Z");
  return Number.isFinite(value.getTime()) && value.toISOString().slice(0, 10) === date;
}

function refuse() {
  throw new Phase9PurchaseEditRefusal("PHASE9_PURCHASE_EDIT_EVIDENCE_INVALID");
}

/** The canonical evidence of a container Purchase voucher edited on a PC, or Phase9PurchaseEditRefusal. */
export function phase9PurchaseEditEnvelope(evidence) {
  const p = evidence?.purchase;
  if (
    !keys(evidence, FIELDS) ||
    !ref(evidence.companyId) ||
    // Only a voucher the cloud already has (container purchases are not created offline).
    !ref(evidence.voucherId) ||
    evidence.voucherId >= PC_ID_BASE ||
    !text(evidence.actorUserId, 255) ||
    !text(evidence.actorUsername, 255) ||
    typeof evidence.requestId !== "string" ||
    !UUID.test(evidence.requestId) ||
    typeof evidence.beforeSha256 !== "string" ||
    !SHA256.test(evidence.beforeSha256) ||
    !validDay(evidence.editedOn) ||
    !keys(p, PURCHASE_FIELDS) ||
    (p.voucherDate !== null && !validDay(p.voucherDate)) ||
    (p.description !== null && typeof p.description !== "string") ||
    (typeof p.description === "string" && p.description.length > 2000) ||
    !Array.isArray(p.items) ||
    p.items.length < 1 ||
    p.items.length > 500
  ) {
    refuse();
  }
  const items = p.items.map((item) => {
    if (
      !keys(item, ITEM_FIELDS) ||
      (item.stockItemId !== null && !ref(item.stockItemId)) ||
      !text(item.itemName, 500) ||
      typeof item.quantity !== "string" ||
      !DECIMAL.test(item.quantity) ||
      typeof item.rate !== "string" ||
      !DECIMAL.test(item.rate)
    ) {
      refuse();
    }
    return { stockItemId: item.stockItemId, itemName: item.itemName, quantity: item.quantity, rate: item.rate };
  });
  return {
    kind: PHASE9_PURCHASE_EDIT_KIND,
    requestId: evidence.requestId,
    companyId: evidence.companyId,
    actorUserId: evidence.actorUserId,
    actorUsername: evidence.actorUsername,
    voucherId: evidence.voucherId,
    beforeSha256: evidence.beforeSha256,
    editedOn: evidence.editedOn,
    purchase: { voucherDate: p.voucherDate, description: p.description, items },
  };
}
