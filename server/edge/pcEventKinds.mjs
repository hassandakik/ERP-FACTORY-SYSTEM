/**
 * Full offline mode, Phases C and D: the event kinds only a PC sends, all on
 * the "payments" stream (so a record a PC created applies before the entries
 * naming it, and an edit after what it edits). Kept out of
 * eventProtocol.mjs, which spreads them into that stream, to keep the
 * protocol module under the source-size cap.
 */
import {
  PHASE9_CUSTOMER_CREATE_KIND,
  PHASE9_CUSTOMER_DUPLICATE_CONFLICT,
  phase9CustomerCreateEnvelope,
} from "./customerCreateEnvelope.mjs";
import {
  PHASE9_CUSTOMER_EDIT_CLASH_CONFLICT,
  PHASE9_CUSTOMER_UPDATE_KIND,
  phase9CustomerUpdateEnvelope,
} from "./customerUpdateEnvelope.mjs";
import {
  PHASE9_SUPPLIER_CREATE_KIND,
  PHASE9_SUPPLIER_DUPLICATE_CONFLICT,
  PHASE9_SUPPLIER_EDIT_CLASH_CONFLICT,
  PHASE9_SUPPLIER_UPDATE_KIND,
  phase9SupplierCreateEnvelope,
  phase9SupplierUpdateEnvelope,
} from "./supplierEnvelope.mjs";
import {
  PHASE9_LEDGER_ACCOUNT_CREATE_KIND,
  PHASE9_LEDGER_ACCOUNT_EDIT_REVIEW_CONFLICT,
  PHASE9_LEDGER_ACCOUNT_REVIEW_CONFLICT,
  PHASE9_LEDGER_ACCOUNT_UPDATE_KIND,
  phase9LedgerAccountCreateEnvelope,
  phase9LedgerAccountUpdateEnvelope,
} from "./ledgerAccountEnvelope.mjs";
import {
  PHASE9_PURCHASE_CHANGED_CONFLICT,
  PHASE9_PURCHASE_EDIT_KIND,
  phase9PurchaseEditEnvelope,
} from "./purchaseEditEnvelope.mjs";
import {
  PHASE9_REVERSAL_CHANGED_CONFLICT,
  PHASE9_VOUCHER_REVERSAL_KIND,
  phase9VoucherReversalEnvelope,
} from "./voucherReversalEnvelope.mjs";
import {
  PHASE9_CUSTOMER_DELETE_CHANGED_CONFLICT,
  PHASE9_CUSTOMER_DELETE_KIND,
  PHASE9_SUPPLIER_DELETE_CHANGED_CONFLICT,
  PHASE9_SUPPLIER_DELETE_KIND,
  phase9CustomerDeleteEnvelope,
  phase9SupplierDeleteEnvelope,
} from "./partyDeleteEnvelope.mjs";
import {
  PHASE9_FACTORY_REQUEST_KIND,
  PHASE9_FACTORY_REVIEW_CONFLICT,
  PHASE9_FACTORY_ROW_CHANGED_CONFLICT,
  phase9FactoryRequestEnvelope,
} from "./factoryRequestEnvelope.mjs";
import {
  PHASE9_CREDIT_NOTE_CHANGED_CONFLICT,
  PHASE9_CREDIT_NOTE_CREATE_KIND,
  PHASE9_CREDIT_NOTE_EDIT_KIND,
  phase9CreditNoteCreateEnvelope,
  phase9CreditNoteEditEnvelope,
} from "./creditNoteEnvelope.mjs";
import {
  PHASE9_JOURNAL_CHANGED_CONFLICT,
  PHASE9_JOURNAL_EDIT_KIND,
  phase9JournalEditEnvelope,
} from "./journalEnvelope.mjs";

/** The PC kinds of the payments stream, built with the protocol's plainKind. */
export function phase9PcPaymentKinds(plainKind) {
  return {
    // Phase C1: a customer created on a PC, before the vouchers that name it.
    [PHASE9_CUSTOMER_CREATE_KIND]: plainKind(
      PHASE9_CUSTOMER_CREATE_KIND,
      phase9CustomerCreateEnvelope,
      "localCustomerId",
      [PHASE9_CUSTOMER_DUPLICATE_CONFLICT]
    ),
    // Phase C2: a customer edited on a PC, after its create (if it was made there).
    [PHASE9_CUSTOMER_UPDATE_KIND]: plainKind(PHASE9_CUSTOMER_UPDATE_KIND, phase9CustomerUpdateEnvelope, "customerId", [
      PHASE9_CUSTOMER_EDIT_CLASH_CONFLICT,
    ]),
    // Phase C3: suppliers created and edited on a PC, before the entries naming them.
    [PHASE9_SUPPLIER_CREATE_KIND]: plainKind(
      PHASE9_SUPPLIER_CREATE_KIND,
      phase9SupplierCreateEnvelope,
      "localSupplierId",
      [PHASE9_SUPPLIER_DUPLICATE_CONFLICT]
    ),
    [PHASE9_SUPPLIER_UPDATE_KIND]: plainKind(PHASE9_SUPPLIER_UPDATE_KIND, phase9SupplierUpdateEnvelope, "supplierId", [
      PHASE9_SUPPLIER_EDIT_CLASH_CONFLICT,
    ]),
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
    // Phase D2: a posted voucher reversed on a PC, held when its original changed in the cloud.
    [PHASE9_VOUCHER_REVERSAL_KIND]: plainKind(
      PHASE9_VOUCHER_REVERSAL_KIND,
      phase9VoucherReversalEnvelope,
      "localVoucherId",
      [PHASE9_REVERSAL_CHANGED_CONFLICT]
    ),
    // Phase D3: customers and suppliers removed on a PC, held when changed or posted to.
    [PHASE9_CUSTOMER_DELETE_KIND]: plainKind(PHASE9_CUSTOMER_DELETE_KIND, phase9CustomerDeleteEnvelope, "customerId", [
      PHASE9_CUSTOMER_DELETE_CHANGED_CONFLICT,
    ]),
    [PHASE9_SUPPLIER_DELETE_KIND]: plainKind(PHASE9_SUPPLIER_DELETE_KIND, phase9SupplierDeleteEnvelope, "supplierId", [
      PHASE9_SUPPLIER_DELETE_CHANGED_CONFLICT,
    ]),
    // Phase D4: Credit and Debit Notes created on a PC.
    // Phase D5: ledger account edits, every one held for review.
    [PHASE9_LEDGER_ACCOUNT_UPDATE_KIND]: plainKind(
      PHASE9_LEDGER_ACCOUNT_UPDATE_KIND,
      phase9LedgerAccountUpdateEnvelope,
      "ledgerAccountId",
      [PHASE9_LEDGER_ACCOUNT_EDIT_REVIEW_CONFLICT]
    ),
    [PHASE9_CREDIT_NOTE_CREATE_KIND]: plainKind(PHASE9_CREDIT_NOTE_CREATE_KIND, phase9CreditNoteCreateEnvelope),
    // Phase D4b: their edits, held when the note changed in the cloud.
    [PHASE9_CREDIT_NOTE_EDIT_KIND]: plainKind(
      PHASE9_CREDIT_NOTE_EDIT_KIND,
      phase9CreditNoteEditEnvelope,
      "localVoucherId",
      [PHASE9_CREDIT_NOTE_CHANGED_CONFLICT]
    ),
    // Phase E: factory requests made on a PC, replayed through the live route.
    [PHASE9_FACTORY_REQUEST_KIND]: plainKind(PHASE9_FACTORY_REQUEST_KIND, phase9FactoryRequestEnvelope, "localRef", [
      PHASE9_FACTORY_ROW_CHANGED_CONFLICT,
      PHASE9_FACTORY_REVIEW_CONFLICT,
    ]),
  };
}
