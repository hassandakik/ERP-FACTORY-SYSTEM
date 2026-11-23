/**
 * Kinds a PC delivers as a finished envelope (the live route wrote it in its
 * own transaction), and their stream. Only the PC route accepts them.
 */
import { PHASE9_PAYMENT_DELETE_KIND, PHASE9_PAYMENT_EDIT_KIND } from "../../edge/phase9PaymentEnvelope.mjs";
import { PHASE9_STOCK_ITEM_EDIT_KIND } from "../../edge/phase9StockItemEditEnvelope.mjs";
import { PHASE9_POS_SALE_CANCEL_KIND, PHASE9_POS_SALE_EDIT_KIND } from "../../edge/phase9PosSaleEnvelope.mjs";
import { PHASE9_RECEIVING_KIND } from "../../edge/phase9ReceivingEnvelope.mjs";
import { PHASE9_ATTACHMENT_KIND, PHASE9_ATTACHMENT_UPDATE_KIND } from "../../edge/phase9AttachmentEnvelope.mjs";
import { PHASE9_STOCK_ITEM_DELETE_KIND } from "../../edge/phase9StockItemLifecycleEnvelope.mjs";
import {
  PHASE9_STOCK_TRANSFER_EDIT_KIND,
  PHASE9_STOCK_TRANSFER_FINALIZE_KIND,
  PHASE9_STOCK_TRANSFER_REVISION_KIND,
  PHASE9_STOCK_TRANSFER_REVISION_REVIEW_KIND,
} from "../../edge/phase9StockTransferWorkflowEnvelope.mjs";
import { PHASE9_CUSTOMER_CREATE_KIND } from "../../edge/phase9CustomerCreateEnvelope.mjs";
import { PHASE9_CUSTOMER_UPDATE_KIND } from "../../edge/phase9CustomerUpdateEnvelope.mjs";
import { PHASE9_SUPPLIER_CREATE_KIND, PHASE9_SUPPLIER_UPDATE_KIND } from "../../edge/phase9SupplierEnvelope.mjs";
import {
  PHASE9_LEDGER_ACCOUNT_CREATE_KIND,
  PHASE9_LEDGER_ACCOUNT_UPDATE_KIND,
} from "../../edge/phase9LedgerAccountEnvelope.mjs";
import { PHASE9_JOURNAL_EDIT_KIND } from "../../edge/phase9JournalEnvelope.mjs";
import { PHASE9_PURCHASE_EDIT_KIND } from "../../edge/phase9PurchaseEditEnvelope.mjs";
import { PHASE9_VOUCHER_REVERSAL_KIND } from "../../edge/phase9VoucherReversalEnvelope.mjs";
import { PHASE9_CUSTOMER_DELETE_KIND, PHASE9_SUPPLIER_DELETE_KIND } from "../../edge/phase9PartyDeleteEnvelope.mjs";
import { PHASE9_FACTORY_REQUEST_KIND } from "../../edge/phase9FactoryRequestEnvelope.mjs";
import { PHASE9_CREDIT_NOTE_CREATE_KIND, PHASE9_CREDIT_NOTE_EDIT_KIND } from "../../edge/phase9CreditNoteEnvelope.mjs";

export const PC_ENVELOPE_KINDS: Readonly<Record<string, string>> = Object.freeze({
  [PHASE9_PAYMENT_EDIT_KIND]: "payments",
  [PHASE9_PAYMENT_DELETE_KIND]: "payments",
  [PHASE9_STOCK_ITEM_EDIT_KIND]: "stock",
  [PHASE9_STOCK_ITEM_DELETE_KIND]: "stock",
  [PHASE9_STOCK_TRANSFER_EDIT_KIND]: "stock",
  [PHASE9_STOCK_TRANSFER_FINALIZE_KIND]: "stock",
  [PHASE9_STOCK_TRANSFER_REVISION_KIND]: "stock",
  [PHASE9_STOCK_TRANSFER_REVISION_REVIEW_KIND]: "stock",
  [PHASE9_RECEIVING_KIND]: "receiving",
  [PHASE9_POS_SALE_EDIT_KIND]: "pos",
  [PHASE9_POS_SALE_CANCEL_KIND]: "pos",
  [PHASE9_ATTACHMENT_KIND]: "attachments",
  [PHASE9_ATTACHMENT_UPDATE_KIND]: "attachments",
  // Phase C1: on the voucher stream, so it applies before the vouchers naming it.
  [PHASE9_CUSTOMER_CREATE_KIND]: "payments",
  // Phase C2: the same stream, so an edit of a PC's own customer follows its create.
  [PHASE9_CUSTOMER_UPDATE_KIND]: "payments",
  // Phase C3: suppliers too, so they apply before the payments and vouchers naming them.
  [PHASE9_SUPPLIER_CREATE_KIND]: "payments",
  [PHASE9_SUPPLIER_UPDATE_KIND]: "payments",
  // Phase C4: ledger accounts too, before the entries naming them.
  [PHASE9_LEDGER_ACCOUNT_CREATE_KIND]: "payments",
  // Phase D5: their edits, after the create.
  [PHASE9_LEDGER_ACCOUNT_UPDATE_KIND]: "payments",
  // Phase D1: on the same stream as the journal it edits.
  [PHASE9_JOURNAL_EDIT_KIND]: "payments",
  // Phase D1b: container Purchase voucher edits, on the voucher stream too.
  [PHASE9_PURCHASE_EDIT_KIND]: "payments",
  // Phase D2: reversals, after the voucher they reverse.
  [PHASE9_VOUCHER_REVERSAL_KIND]: "payments",
  // Phase D3: deletes, after the entries naming the record.
  [PHASE9_CUSTOMER_DELETE_KIND]: "payments",
  [PHASE9_SUPPLIER_DELETE_KIND]: "payments",
  // Phase D4: Credit and Debit Notes, vouchers on the same stream.
  [PHASE9_CREDIT_NOTE_CREATE_KIND]: "payments",
  [PHASE9_CREDIT_NOTE_EDIT_KIND]: "payments",
  // Phase E: factory requests, in the order they were made, after the records they name.
  [PHASE9_FACTORY_REQUEST_KIND]: "payments",
});
