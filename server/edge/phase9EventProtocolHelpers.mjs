// Extracted from ./phase9EventProtocol.mjs
import {
  PHASE9_STOCK_ITEM_CREATE_KIND,
  PHASE9_STOCK_ITEM_DELETE_KIND,
  PHASE9_STOCK_ITEM_NAME_EXISTS_CONFLICT,
  phase9StockItemCreateEnvelope,
  phase9StockItemDeleteEnvelope,
} from "./phase9StockItemLifecycleEnvelope.mjs";
import {
  PHASE9_STOCK_ITEM_CHANGED_CONFLICT,
  PHASE9_STOCK_ITEM_EDIT_KIND,
  phase9StockItemEditEnvelope,
} from "./phase9StockItemEditEnvelope.mjs";
import { canonicalEvidence } from "./edgeSyncStageProtocol.mjs";
import { PHASE9_JOURNAL_KIND, phase9JournalEnvelope } from "./phase9JournalEnvelope.mjs";
import { phase9PcPaymentKinds } from "./phase9PcEventKinds.mjs";
import {
  PHASE9_PURCHASE_VOUCHER_KIND,
  PHASE9_SALES_VOUCHER_KIND,
  phase9PurchaseVoucherEnvelope,
  phase9SalesVoucherEnvelope,
} from "./phase9AccountingVoucherEnvelope.mjs";
import { phase9PressingEnvelope } from "./phase9PressingEnvelope.mjs";
import {
  PHASE9_STOCK_ADJUST_KIND,
  PHASE9_STOCK_NEGATIVE_CONFLICT,
  PHASE9_STOCK_TRANSFER_KIND,
  phase9StockAdjustEnvelope,
  phase9StockTransferEnvelope,
} from "./phase9StockEnvelope.mjs";
import {
  PHASE9_POS_CASH_ACCOUNT_CONFLICT,
  PHASE9_POS_NEGATIVE_CONFLICT,
  PHASE9_POS_SALE_CANCEL_KIND,
  PHASE9_POS_SALE_EDIT_KIND,
  PHASE9_POS_SALE_KIND,
  phase9PosSaleCancelEnvelope,
  phase9PosSaleEditEnvelope,
  phase9PosSaleEnvelope,
} from "./phase9PosSaleEnvelope.mjs";
import {
  PHASE9_RECEIVING_KIND,
  PHASE9_RECEIVING_ORDER_CHANGED,
  phase9ReceivingEnvelope,
} from "./phase9ReceivingEnvelope.mjs";
import {
  PHASE9_ATTACHMENT_FILE_CHANGED,
  PHASE9_ATTACHMENT_FOLDER_MISSING,
  PHASE9_ATTACHMENT_KIND,
  PHASE9_ATTACHMENT_UPDATE_KIND,
  phase9AttachmentEnvelope,
  phase9AttachmentUpdateEnvelope,
} from "./phase9AttachmentEnvelope.mjs";
import {
  PHASE9_PAYMENT_CHANGED_CONFLICT,
  PHASE9_PAYMENT_DELETE_KIND,
  PHASE9_PAYMENT_EDIT_KIND,
  PHASE9_PAYMENT_KIND,
  phase9PaymentDeleteEnvelope,
  phase9PaymentEditEnvelope,
  phase9PaymentEnvelope,
} from "./phase9PaymentEnvelope.mjs";
import {
  PHASE9_STOCK_TRANSFER_CHANGED_CONFLICT,
  PHASE9_STOCK_TRANSFER_EDIT_KIND,
  PHASE9_STOCK_TRANSFER_FINALIZE_KIND,
  PHASE9_STOCK_TRANSFER_REVISION_KIND,
  PHASE9_STOCK_TRANSFER_REVISION_REVIEW_KIND,
  phase9StockTransferEditEnvelope,
  phase9StockTransferFinalizeEnvelope,
  phase9StockTransferRevisionEnvelope,
  phase9StockTransferRevisionReviewEnvelope,
} from "./phase9StockTransferWorkflowEnvelope.mjs";

// Key order is not significant (JSONB reorders keys); values and the exact
// set of keys are.
function stableEqual(left, right) {
  return JSON.stringify(canonicalEvidence(left)) === JSON.stringify(canonicalEvidence(right));
}

/**
 * Rebuild the envelope from the received payload. Any extra, missing or
 * altered field (for example inventoryFinalized: true) fails closed.
 */
function pressingPayload(payload) {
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

const stockAdjustPayload = (payload) => rebuiltPayload(payload, PHASE9_STOCK_ADJUST_KIND, phase9StockAdjustEnvelope);

const stockTransferPayload = (payload) =>
  rebuiltPayload(payload, PHASE9_STOCK_TRANSFER_KIND, phase9StockTransferEnvelope);

const stockItemEditPayload = (payload) =>
  rebuiltPayload(payload, PHASE9_STOCK_ITEM_EDIT_KIND, phase9StockItemEditEnvelope);

/** A kind referenced by `field` of its payload; only `overridable` conflicts can be approved. */
const plainKind = (kind, envelope, field = "localVoucherId", overridable = []) =>
  Object.freeze({
    parse: (payload) => rebuiltPayload(payload, kind, envelope),
    localRef: (payload) => payload[field],
    overridable: Object.freeze(overridable),
  });

function rebuiltPayload(payload, kind, envelope) {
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

const posSalePayload = (payload) => rebuiltPayload(payload, PHASE9_POS_SALE_KIND, phase9PosSaleEnvelope);

const posSaleEditPayload = (payload) => rebuiltPayload(payload, PHASE9_POS_SALE_EDIT_KIND, phase9PosSaleEditEnvelope);

const posSaleCancelPayload = (payload) =>
  rebuiltPayload(payload, PHASE9_POS_SALE_CANCEL_KIND, phase9PosSaleCancelEnvelope);

const receivingPayload = (payload) => rebuiltPayload(payload, PHASE9_RECEIVING_KIND, phase9ReceivingEnvelope);

const attachmentPayload = (payload) => rebuiltPayload(payload, PHASE9_ATTACHMENT_KIND, phase9AttachmentEnvelope);

/**
 * `overridable` lists the conflict codes an Admin/Developer may resolve with
 * an "approve-override" decision (apply anyway). Every other conflict can
 * only be rejected: the cloud keeps its state and the event is not applied.
 */
export const STREAMS = Object.freeze({
  pressing: Object.freeze({
    kinds: Object.freeze({
      "pressing.confirmation.v1": Object.freeze({
        parse: pressingPayload,
        localRef: (payload) => payload.localConfirmationId,
        overridable: Object.freeze([]),
      }),
    }),
  }),
  stock: Object.freeze({
    kinds: Object.freeze({
      [PHASE9_STOCK_ADJUST_KIND]: Object.freeze({
        parse: stockAdjustPayload,
        localRef: (payload) => payload.localMovementId,
        overridable: Object.freeze([PHASE9_STOCK_NEGATIVE_CONFLICT]),
      }),
      [PHASE9_STOCK_TRANSFER_KIND]: Object.freeze({
        parse: stockTransferPayload,
        localRef: (payload) => payload.localTransferId,
        overridable: Object.freeze([PHASE9_STOCK_NEGATIVE_CONFLICT]),
      }),
      [PHASE9_STOCK_ITEM_EDIT_KIND]: Object.freeze({
        parse: stockItemEditPayload,
        localRef: (payload) => payload.localEditId,
        overridable: Object.freeze([PHASE9_STOCK_ITEM_CHANGED_CONFLICT]),
      }),
      // Plan batch 2: items created / deleted on the LAN, on the same stream
      // so a create always applies before the records that use the item.
      [PHASE9_STOCK_ITEM_CREATE_KIND]: Object.freeze({
        parse: (payload) => rebuiltPayload(payload, PHASE9_STOCK_ITEM_CREATE_KIND, phase9StockItemCreateEnvelope),
        localRef: (payload) => payload.localStockItemId,
        overridable: Object.freeze([PHASE9_STOCK_ITEM_NAME_EXISTS_CONFLICT]),
      }),
      [PHASE9_STOCK_ITEM_DELETE_KIND]: plainKind(
        PHASE9_STOCK_ITEM_DELETE_KIND,
        phase9StockItemDeleteEnvelope,
        "stockItemId"
      ),
      // Plan batch 3: changes to existing transfers, on the same stream as the
      // transfers themselves so a change never applies before its transfer.
      [PHASE9_STOCK_TRANSFER_EDIT_KIND]: Object.freeze({
        parse: (payload) => rebuiltPayload(payload, PHASE9_STOCK_TRANSFER_EDIT_KIND, phase9StockTransferEditEnvelope),
        localRef: (payload) => payload.localEditId,
        overridable: Object.freeze([PHASE9_STOCK_TRANSFER_CHANGED_CONFLICT]),
      }),
      [PHASE9_STOCK_TRANSFER_FINALIZE_KIND]: Object.freeze({
        parse: (payload) =>
          rebuiltPayload(payload, PHASE9_STOCK_TRANSFER_FINALIZE_KIND, phase9StockTransferFinalizeEnvelope),
        localRef: (payload) => payload.localEditId,
        overridable: Object.freeze([PHASE9_STOCK_TRANSFER_CHANGED_CONFLICT]),
      }),
      // A stale revision is held but reject-only: the revision service refuses it whatever the decision.
      [PHASE9_STOCK_TRANSFER_REVISION_KIND]: plainKind(
        PHASE9_STOCK_TRANSFER_REVISION_KIND,
        phase9StockTransferRevisionEnvelope,
        "localRevisionId"
      ),
      [PHASE9_STOCK_TRANSFER_REVISION_REVIEW_KIND]: Object.freeze({
        parse: (payload) =>
          rebuiltPayload(
            payload,
            PHASE9_STOCK_TRANSFER_REVISION_REVIEW_KIND,
            phase9StockTransferRevisionReviewEnvelope
          ),
        localRef: (payload) => payload.localEditId,
        overridable: Object.freeze([]),
      }),
    }),
  }),
  pos: Object.freeze({
    kinds: Object.freeze({
      [PHASE9_POS_SALE_KIND]: Object.freeze({
        parse: posSalePayload,
        localRef: (payload) => payload.localVoucherId,
        overridable: Object.freeze([PHASE9_POS_NEGATIVE_CONFLICT, PHASE9_POS_CASH_ACCOUNT_CONFLICT]),
      }),
      // Same stream as the sale, so an edit can never be applied before it.
      [PHASE9_POS_SALE_EDIT_KIND]: Object.freeze({
        parse: posSaleEditPayload,
        localRef: (payload) => payload.localVoucherId,
        overridable: Object.freeze([PHASE9_POS_NEGATIVE_CONFLICT]),
      }),
      [PHASE9_POS_SALE_CANCEL_KIND]: Object.freeze({
        parse: posSaleCancelPayload,
        localRef: (payload) => payload.localVoucherId,
        overridable: Object.freeze([]),
      }),
    }),
  }),
  receiving: Object.freeze({
    kinds: Object.freeze({
      [PHASE9_RECEIVING_KIND]: Object.freeze({
        parse: receivingPayload,
        localRef: (payload) => payload.localOffloadId,
        overridable: Object.freeze([PHASE9_RECEIVING_ORDER_CHANGED]),
      }),
    }),
  }),
  attachments: Object.freeze({
    kinds: Object.freeze({
      [PHASE9_ATTACHMENT_KIND]: Object.freeze({
        parse: attachmentPayload,
        localRef: (payload) => payload.localFileId,
        overridable: Object.freeze([PHASE9_ATTACHMENT_FOLDER_MISSING]),
      }),
      // Plan batch 4: renames and moves, after the upload on the same stream.
      [PHASE9_ATTACHMENT_UPDATE_KIND]: Object.freeze({
        parse: (payload) => rebuiltPayload(payload, PHASE9_ATTACHMENT_UPDATE_KIND, phase9AttachmentUpdateEnvelope),
        localRef: (payload) => payload.localFileId,
        overridable: Object.freeze([PHASE9_ATTACHMENT_FILE_CHANGED]),
      }),
    }),
  }),
  payments: Object.freeze({
    kinds: Object.freeze({
      [PHASE9_PAYMENT_KIND]: plainKind(PHASE9_PAYMENT_KIND, phase9PaymentEnvelope),
      // Plan batch 4: edits and deletes, on the same stream as the payment itself.
      [PHASE9_PAYMENT_EDIT_KIND]: Object.freeze({
        parse: (payload) => rebuiltPayload(payload, PHASE9_PAYMENT_EDIT_KIND, phase9PaymentEditEnvelope),
        localRef: (payload) => payload.localVoucherId,
        overridable: Object.freeze([PHASE9_PAYMENT_CHANGED_CONFLICT]),
      }),
      [PHASE9_JOURNAL_KIND]: plainKind(PHASE9_JOURNAL_KIND, phase9JournalEnvelope), // PC entries: journals, sales, purchases
      [PHASE9_SALES_VOUCHER_KIND]: plainKind(PHASE9_SALES_VOUCHER_KIND, phase9SalesVoucherEnvelope),
      [PHASE9_PURCHASE_VOUCHER_KIND]: plainKind(PHASE9_PURCHASE_VOUCHER_KIND, phase9PurchaseVoucherEnvelope),
      // Phases C and D: records and edits only a PC makes (phase9PcEventKinds.mjs).
      ...phase9PcPaymentKinds(plainKind),
      [PHASE9_PAYMENT_DELETE_KIND]: Object.freeze({
        parse: (payload) => rebuiltPayload(payload, PHASE9_PAYMENT_DELETE_KIND, phase9PaymentDeleteEnvelope),
        localRef: (payload) => payload.localVoucherId,
        overridable: Object.freeze([PHASE9_PAYMENT_CHANGED_CONFLICT]),
      }),
    }),
  }),
});
