import {
  UUID,
  DECIMAL,
  PAYMENT_TYPES,
  MAX_ITEMS,
  Phase9PosSaleRefusal,
  ref,
  validDay,
} from "./phase9PosSaleEnvelopeHelpers.mjs";
export { PHASE9_POS_SALE_KIND, Phase9PosSaleRefusal, phase9PosSaleEnvelope } from "./phase9PosSaleEnvelopeHelpers.mjs";

export const PHASE9_POS_NEGATIVE_CONFLICT = "PHASE9_POS_STOCK_WOULD_GO_NEGATIVE";
export const PHASE9_POS_CASH_ACCOUNT_CONFLICT = "PHASE9_POS_CASH_ACCOUNT_CHANGED";

/** LAN invoice number for one site sequence, e.g. LAN-5B0C-000123. */
export function phase9PosInvoiceNumber(siteId, sequence) {
  if (typeof siteId !== "string" || !UUID.test(siteId)) throw new Phase9PosSaleRefusal("PHASE9_POS_SITE_INVALID");
  const n = BigInt(sequence);
  if (n < 1n) throw new Phase9PosSaleRefusal("PHASE9_POS_SEQUENCE_INVALID");
  return `LAN-${siteId.slice(0, 4).toUpperCase()}-${n.toString().padStart(6, "0")}`;
}

export const PHASE9_POS_SALE_EDIT_KIND = "pos.sale-edit.v1";
const EDIT_FIELDS = Object.freeze([
  "actorUserId",
  "actorUsername",
  "businessDate",
  "companyId",
  "edit",
  "localVoucherId",
  "requestId",
  "voucherRef",
]);
const EDIT_BODY_FIELDS = Object.freeze([
  "description",
  "isCreditSale",
  "items",
  "locationId",
  "paymentAccountId",
  "paymentAccountType",
  "voucherDate",
]);

function editLine(line) {
  if (
    !line ||
    typeof line !== "object" ||
    Array.isArray(line) ||
    Object.keys(line).sort().join(",") !== "existing,quantity,sellingPrice,stockItemId" ||
    typeof line.existing !== "boolean" ||
    !ref(line.stockItemId) ||
    typeof line.quantity !== "string" ||
    !DECIMAL.test(line.quantity) ||
    !/[1-9]/.test(line.quantity) ||
    typeof line.sellingPrice !== "string" ||
    !DECIMAL.test(line.sellingPrice)
  ) {
    throw new Phase9PosSaleRefusal("PHASE9_POS_EVIDENCE_INVALID");
  }
  return {
    existing: line.existing,
    stockItemId: line.stockItemId,
    quantity: line.quantity,
    sellingPrice: line.sellingPrice,
  };
}

/**
 * A POS sale edit (a return or correction of an existing sale) recorded on
 * the factory LAN server. `voucherRef` identifies the sale in the cloud: its
 * client sale id when it has one (offline sales always do), otherwise the
 * voucher id, which is the same in the cloud for sales made before the
 * outage. `existing` marks lines that were already on the sale, so the cloud
 * keeps their original cost.
 */
export function phase9PosSaleEditEnvelope(evidence) {
  if (
    !evidence ||
    typeof evidence !== "object" ||
    Array.isArray(evidence) ||
    Object.keys(evidence).sort().join(",") !== EDIT_FIELDS.join(",") ||
    !ref(evidence.companyId) ||
    !ref(evidence.localVoucherId) ||
    typeof evidence.actorUserId !== "string" ||
    evidence.actorUserId.length < 1 ||
    evidence.actorUserId.length > 255 ||
    typeof evidence.actorUsername !== "string" ||
    evidence.actorUsername.length < 1 ||
    evidence.actorUsername.length > 255 ||
    typeof evidence.requestId !== "string" ||
    !UUID.test(evidence.requestId) ||
    !validDay(evidence.businessDate) ||
    !evidence.voucherRef ||
    typeof evidence.voucherRef !== "object" ||
    Object.keys(evidence.voucherRef).sort().join(",") !== "clientSaleId,voucherId" ||
    (evidence.voucherRef.clientSaleId !== null &&
      (typeof evidence.voucherRef.clientSaleId !== "string" || !UUID.test(evidence.voucherRef.clientSaleId))) ||
    !ref(evidence.voucherRef.voucherId)
  ) {
    throw new Phase9PosSaleRefusal("PHASE9_POS_EVIDENCE_INVALID");
  }
  const edit = evidence.edit;
  if (
    !edit ||
    typeof edit !== "object" ||
    Array.isArray(edit) ||
    Object.keys(edit).sort().join(",") !== EDIT_BODY_FIELDS.join(",") ||
    (edit.description !== null && (typeof edit.description !== "string" || edit.description.length > 2000)) ||
    typeof edit.isCreditSale !== "boolean" ||
    (edit.locationId !== null && !ref(edit.locationId)) ||
    (edit.paymentAccountId !== null && !ref(edit.paymentAccountId)) ||
    (edit.paymentAccountType !== null && !PAYMENT_TYPES.has(edit.paymentAccountType)) ||
    (edit.voucherDate !== null && !validDay(edit.voucherDate)) ||
    !Array.isArray(edit.items) ||
    edit.items.length < 1 ||
    edit.items.length > MAX_ITEMS
  ) {
    throw new Phase9PosSaleRefusal("PHASE9_POS_EVIDENCE_INVALID");
  }
  return {
    kind: PHASE9_POS_SALE_EDIT_KIND,
    requestId: evidence.requestId,
    companyId: evidence.companyId,
    actorUserId: evidence.actorUserId,
    actorUsername: evidence.actorUsername,
    localVoucherId: evidence.localVoucherId,
    businessDate: evidence.businessDate,
    voucherRef: { clientSaleId: evidence.voucherRef.clientSaleId, voucherId: evidence.voucherRef.voucherId },
    edit: {
      description: edit.description,
      isCreditSale: edit.isCreditSale,
      locationId: edit.locationId,
      paymentAccountId: edit.paymentAccountId,
      paymentAccountType: edit.paymentAccountType,
      voucherDate: edit.voucherDate,
      items: edit.items.map(editLine),
    },
  };
}

export const PHASE9_POS_SALE_CANCEL_KIND = "pos.sale-cancel.v1";
const CANCEL_FIELDS = Object.freeze([
  "actorUserId",
  "actorUsername",
  "businessDate",
  "companyId",
  "localVoucherId",
  "requestId",
  "voucherRef",
]);

/** A POS sale cancelled (voucher deleted) on the factory LAN server. */
export function phase9PosSaleCancelEnvelope(evidence) {
  if (
    !evidence ||
    typeof evidence !== "object" ||
    Array.isArray(evidence) ||
    Object.keys(evidence).sort().join(",") !== CANCEL_FIELDS.join(",") ||
    !ref(evidence.companyId) ||
    !ref(evidence.localVoucherId) ||
    typeof evidence.actorUserId !== "string" ||
    evidence.actorUserId.length < 1 ||
    evidence.actorUserId.length > 255 ||
    typeof evidence.actorUsername !== "string" ||
    evidence.actorUsername.length < 1 ||
    evidence.actorUsername.length > 255 ||
    typeof evidence.requestId !== "string" ||
    !UUID.test(evidence.requestId) ||
    !validDay(evidence.businessDate) ||
    !evidence.voucherRef ||
    typeof evidence.voucherRef !== "object" ||
    Object.keys(evidence.voucherRef).sort().join(",") !== "clientSaleId,voucherId" ||
    (evidence.voucherRef.clientSaleId !== null &&
      (typeof evidence.voucherRef.clientSaleId !== "string" || !UUID.test(evidence.voucherRef.clientSaleId))) ||
    !ref(evidence.voucherRef.voucherId)
  ) {
    throw new Phase9PosSaleRefusal("PHASE9_POS_EVIDENCE_INVALID");
  }
  return {
    kind: PHASE9_POS_SALE_CANCEL_KIND,
    requestId: evidence.requestId,
    companyId: evidence.companyId,
    actorUserId: evidence.actorUserId,
    actorUsername: evidence.actorUsername,
    localVoucherId: evidence.localVoucherId,
    businessDate: evidence.businessDate,
    voucherRef: { clientSaleId: evidence.voucherRef.clientSaleId, voucherId: evidence.voucherRef.voucherId },
  };
}
