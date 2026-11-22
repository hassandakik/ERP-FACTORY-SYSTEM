// Extracted from ./phase9EventProtocol.mjs
import { PHASE9_STOCK_ITEM_EDIT_KIND, phase9StockItemEditEnvelope } from "./phase9StockItemEditEnvelope.mjs";
import { canonicalEvidence } from "./edgeSyncStageProtocol.mjs";
import { phase9PressingEnvelope } from "./phase9PressingEnvelope.mjs";
import {
  PHASE9_STOCK_ADJUST_KIND,
  PHASE9_STOCK_TRANSFER_KIND,
  phase9StockAdjustEnvelope,
  phase9StockTransferEnvelope,
} from "./phase9StockEnvelope.mjs";
import {
  PHASE9_POS_SALE_CANCEL_KIND,
  PHASE9_POS_SALE_EDIT_KIND,
  PHASE9_POS_SALE_KIND,
  phase9PosSaleCancelEnvelope,
  phase9PosSaleEditEnvelope,
  phase9PosSaleEnvelope,
} from "./phase9PosSaleEnvelope.mjs";
import { PHASE9_RECEIVING_KIND, phase9ReceivingEnvelope } from "./phase9ReceivingEnvelope.mjs";
import { PHASE9_ATTACHMENT_KIND, phase9AttachmentEnvelope } from "./phase9AttachmentEnvelope.mjs";

// Key order is not significant (JSONB reorders keys); values and the exact
// set of keys are.
function stableEqual(left, right) {
  return JSON.stringify(canonicalEvidence(left)) === JSON.stringify(canonicalEvidence(right));
}

/**
 * Rebuild the envelope from the received payload. Any extra, missing or
 * altered field (for example inventoryFinalized: true) fails closed.
 */
export function pressingPayload(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  if (payload.kind !== "pressing.confirmation.v1" || payload.inventoryFinalized !== false) return null;
  const { kind: _kind, inventoryFinalized: _final, ...evidence } = payload;
  let rebuilt;
  try {
    rebuilt = phase9PressingEnvelope(evidence);
  } catch {
    return null;
  }
  return stableEqual(rebuilt, payload) ? rebuilt : null;
}

export const stockAdjustPayload = (payload) =>
  rebuiltPayload(payload, PHASE9_STOCK_ADJUST_KIND, phase9StockAdjustEnvelope);

export const stockTransferPayload = (payload) =>
  rebuiltPayload(payload, PHASE9_STOCK_TRANSFER_KIND, phase9StockTransferEnvelope);

export const stockItemEditPayload = (payload) =>
  rebuiltPayload(payload, PHASE9_STOCK_ITEM_EDIT_KIND, phase9StockItemEditEnvelope);

/** A kind referenced by `field` of its payload; only `overridable` conflicts can be approved. */
export const plainKind = (kind, envelope, field = "localVoucherId", overridable = []) =>
  Object.freeze({
    parse: (payload) => rebuiltPayload(payload, kind, envelope),
    localRef: (payload) => payload[field],
    overridable: Object.freeze(overridable),
  });

export function rebuiltPayload(payload, kind, envelope) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  if (payload.kind !== kind) return null;
  const { kind: _kind, ...evidence } = payload;
  let rebuilt;
  try {
    rebuilt = envelope(evidence);
  } catch {
    return null;
  }
  return stableEqual(rebuilt, payload) ? rebuilt : null;
}

export const posSalePayload = (payload) => rebuiltPayload(payload, PHASE9_POS_SALE_KIND, phase9PosSaleEnvelope);

export const posSaleEditPayload = (payload) =>
  rebuiltPayload(payload, PHASE9_POS_SALE_EDIT_KIND, phase9PosSaleEditEnvelope);

export const posSaleCancelPayload = (payload) =>
  rebuiltPayload(payload, PHASE9_POS_SALE_CANCEL_KIND, phase9PosSaleCancelEnvelope);

export const receivingPayload = (payload) => rebuiltPayload(payload, PHASE9_RECEIVING_KIND, phase9ReceivingEnvelope);

export const attachmentPayload = (payload) => rebuiltPayload(payload, PHASE9_ATTACHMENT_KIND, phase9AttachmentEnvelope);
