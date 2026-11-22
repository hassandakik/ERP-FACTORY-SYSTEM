// Extracted from ./phase9EventProtocol.mjs
import {
  PHASE9_STOCK_ITEM_CREATE_KIND,
  PHASE9_STOCK_ITEM_DELETE_KIND,
  PHASE9_STOCK_ITEM_NAME_EXISTS_CONFLICT,
  phase9StockItemCreateEnvelope,
  phase9StockItemDeleteEnvelope,
} from "./phase9StockItemLifecycleEnvelope.mjs";
import { PHASE9_STOCK_ITEM_CHANGED_CONFLICT, PHASE9_STOCK_ITEM_EDIT_KIND } from "./phase9StockItemEditEnvelope.mjs";
import {
  PHASE9_JOURNAL_CHANGED_CONFLICT,
  PHASE9_JOURNAL_EDIT_KIND,
  PHASE9_JOURNAL_KIND,
  phase9JournalEditEnvelope,
  phase9JournalEnvelope,
} from "./phase9JournalEnvelope.mjs";
import {
  PHASE9_PURCHASE_VOUCHER_KIND,
  PHASE9_SALES_VOUCHER_KIND,
  phase9PurchaseVoucherEnvelope,
  phase9SalesVoucherEnvelope,
} from "./phase9AccountingVoucherEnvelope.mjs";
import {
  PHASE9_CUSTOMER_CREATE_KIND,
  PHASE9_CUSTOMER_DUPLICATE_CONFLICT,
  phase9CustomerCreateEnvelope,
} from "./phase9CustomerCreateEnvelope.mjs";
import {
  PHASE9_CUSTOMER_EDIT_CLASH_CONFLICT,
  PHASE9_CUSTOMER_UPDATE_KIND,
  phase9CustomerUpdateEnvelope,
} from "./phase9CustomerUpdateEnvelope.mjs";
import {
  PHASE9_SUPPLIER_CREATE_KIND,
  PHASE9_SUPPLIER_DUPLICATE_CONFLICT,
  PHASE9_SUPPLIER_EDIT_CLASH_CONFLICT,
  PHASE9_SUPPLIER_UPDATE_KIND,
  phase9SupplierCreateEnvelope,
  phase9SupplierUpdateEnvelope,
} from "./phase9SupplierEnvelope.mjs";
import {
  PHASE9_LEDGER_ACCOUNT_CREATE_KIND,
  PHASE9_LEDGER_ACCOUNT_REVIEW_CONFLICT,
  phase9LedgerAccountCreateEnvelope,
} from "./phase9LedgerAccountEnvelope.mjs";
import {
  PHASE9_PURCHASE_CHANGED_CONFLICT,
  PHASE9_PURCHASE_EDIT_KIND,
  phase9PurchaseEditEnvelope,
} from "./phase9PurchaseEditEnvelope.mjs";
import {
  PHASE9_STOCK_ADJUST_KIND,
  PHASE9_STOCK_NEGATIVE_CONFLICT,
  PHASE9_STOCK_TRANSFER_KIND,
} from "./phase9StockEnvelope.mjs";
import {
  PHASE9_POS_CASH_ACCOUNT_CONFLICT,
  PHASE9_POS_NEGATIVE_CONFLICT,
  PHASE9_POS_SALE_CANCEL_KIND,
  PHASE9_POS_SALE_EDIT_KIND,
  PHASE9_POS_SALE_KIND,
} from "./phase9PosSaleEnvelope.mjs";
import { PHASE9_RECEIVING_KIND, PHASE9_RECEIVING_ORDER_CHANGED } from "./phase9ReceivingEnvelope.mjs";
import {
  PHASE9_ATTACHMENT_FILE_CHANGED,
  PHASE9_ATTACHMENT_FOLDER_MISSING,
  PHASE9_ATTACHMENT_KIND,
  PHASE9_ATTACHMENT_UPDATE_KIND,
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
import {
  pressingPayload,
  stockAdjustPayload,
  stockTransferPayload,
  stockItemEditPayload,
  rebuiltPayload,
  plainKind,
  posSalePayload,
  posSaleEditPayload,
  posSaleCancelPayload,
  receivingPayload,
  attachmentPayload,
} from "./phase9EventProtocolHelpers.mjs";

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
      // Phase C1: a customer created on a PC, before the vouchers that name it.
      [PHASE9_CUSTOMER_CREATE_KIND]: plainKind(
        PHASE9_CUSTOMER_CREATE_KIND,
        phase9CustomerCreateEnvelope,
        "localCustomerId",
        [PHASE9_CUSTOMER_DUPLICATE_CONFLICT]
      ),
      // Phase C2: a customer edited on a PC, after its create (if it was made there).
      [PHASE9_CUSTOMER_UPDATE_KIND]: plainKind(
        PHASE9_CUSTOMER_UPDATE_KIND,
        phase9CustomerUpdateEnvelope,
        "customerId",
        [PHASE9_CUSTOMER_EDIT_CLASH_CONFLICT]
      ),
      // Phase C3: suppliers created and edited on a PC, before the entries naming them.
      [PHASE9_SUPPLIER_CREATE_KIND]: plainKind(
        PHASE9_SUPPLIER_CREATE_KIND,
        phase9SupplierCreateEnvelope,
        "localSupplierId",
        [PHASE9_SUPPLIER_DUPLICATE_CONFLICT]
      ),
      [PHASE9_SUPPLIER_UPDATE_KIND]: plainKind(
        PHASE9_SUPPLIER_UPDATE_KIND,
        phase9SupplierUpdateEnvelope,
        "supplierId",
        [PHASE9_SUPPLIER_EDIT_CLASH_CONFLICT]
      ),
      // Phase C4: a ledger account created on a PC, always held for review.
      [PHASE9_LEDGER_ACCOUNT_CREATE_KIND]: plainKind(
        PHASE9_LEDGER_ACCOUNT_CREATE_KIND,
        phase9LedgerAccountCreateEnvelope,
        "localLedgerAccountId",
        [PHASE9_LEDGER_ACCOUNT_REVIEW_CONFLICT]
      ),
      // Phase D1: a posted Journal edited on a PC, held when the cloud changed it.
      [PHASE9_JOURNAL_EDIT_KIND]: plainKind(PHASE9_JOURNAL_EDIT_KIND, phase9JournalEditEnvelope, "localVoucherId", [
        PHASE9_JOURNAL_CHANGED_CONFLICT,
      ]),
      // Phase D1b: a container Purchase voucher edited on a PC, held when the cloud changed it.
      [PHASE9_PURCHASE_EDIT_KIND]: plainKind(PHASE9_PURCHASE_EDIT_KIND, phase9PurchaseEditEnvelope, "voucherId", [
        PHASE9_PURCHASE_CHANGED_CONFLICT,
      ]),
      [PHASE9_PAYMENT_DELETE_KIND]: Object.freeze({
        parse: (payload) => rebuiltPayload(payload, PHASE9_PAYMENT_DELETE_KIND, phase9PaymentDeleteEnvelope),
        localRef: (payload) => payload.localVoucherId,
        overridable: Object.freeze([PHASE9_PAYMENT_CHANGED_CONFLICT]),
      }),
    }),
  }),
});
