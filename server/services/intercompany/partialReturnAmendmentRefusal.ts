import { isRecord } from "@shared/typeGuards";

// Only exact owned refusal messages, fixed codes and known SQLSTATEs are logged.
const knownCodes = new Set([
  "AMENDMENT_INVENTORY_MISSING",
  "AMENDMENT_RETURN_ITEM_MISMATCH",
  "AMENDMENT_NET_QUANTITY_MISMATCH",
  "AMENDMENT_OPENING_QUANTITY_MISMATCH",
  "AMENDMENT_CANONICAL_INVERSE_SHORTAGE",
  "AMENDMENT_CANONICAL_BALANCE_MISMATCH",
  "AMENDMENT_STOCK_SCOPE_MISMATCH",
  "AMENDMENT_DUPLICATE_STOCK_ITEM",
  "AMENDMENT_CANONICAL_BALANCE_MISSING",
  "AMENDMENT_ACCOUNTING_PERIOD_CLOSED",
  "AMENDMENT_COST_MEMORY_CHANGED",
  "AMENDMENT_CREDIT_MISSING",
  "AMENDMENT_DATED_ORIGINAL_AMBIGUOUS",
  "AMENDMENT_DATED_ORIGINAL_DATE",
  "AMENDMENT_DEBIT_MISSING",
  "AMENDMENT_DUPLICATE_INVERSE",
  "AMENDMENT_DUPLICATE_RECEIPT",
  "AMENDMENT_DUPLICATE_SALE",
  "AMENDMENT_HISTORICAL_DATE_MISMATCH",
  "AMENDMENT_INVENTORY_TIMESTAMP_CHANGED",
  "AMENDMENT_LEDGER_CHANGED",
  "AMENDMENT_LEDGER_DUPLICATE_VOUCHER",
  "AMENDMENT_LEDGER_HEADER_CHANGED_OR_UNSUPPORTED",
  "AMENDMENT_LEDGER_MEMBERSHIP_CHANGED",
  "AMENDMENT_LEDGER_SIDE_UNSUPPORTED",
  "AMENDMENT_LEDGER_TARGET_OR_FX_UNSUPPORTED",
  "AMENDMENT_LEDGER_VOUCHER_CHANGED",
  "AMENDMENT_LINKED_PAYMENT_REPLAY_REQUIRED",
  "AMENDMENT_NEGATIVE_LAYER_REPLAY_REQUIRED",
  "AMENDMENT_NEGATIVE_STOCK",
  "AMENDMENT_ORIGINAL_MOVEMENT_CHANGED",
  "AMENDMENT_ORIGINAL_VOUCHERS_MISSING",
  "AMENDMENT_PAIR_LEGS_AMBIGUOUS",
  "AMENDMENT_PERPETUAL_MODE_UNSUPPORTED",
  "AMENDMENT_PRIOR_CLEARING_NOT_ZERO",
  "AMENDMENT_PRIOR_MIXED_TARGET",
  "AMENDMENT_PRIOR_REVISION_UNSUPPORTED",
  "AMENDMENT_PRIOR_UNKNOWN_TARGET",
  "AMENDMENT_QUANTITY_CHANGED",
  "AMENDMENT_RECEIPT_MOVEMENT_MISSING",
  "AMENDMENT_RELEASED_CREDIT_UNVERIFIED",
  "AMENDMENT_RETURN_INVENTORY_MISSING",
  "AMENDMENT_RETURN_SUPPLIER_MISSING",
  "AMENDMENT_RETURN_VARIANCE_AMBIGUOUS",
  "AMENDMENT_RETURN_VARIANCE_UNEXPECTED",
  "AMENDMENT_RETURN_VOUCHERS_AMBIGUOUS",
  "AMENDMENT_REVISION_AUDIT_INCOMPLETE",
  "AMENDMENT_SALE_LINE_AMBIGUOUS",
  "AMENDMENT_SHORTAGE_SETTLEMENT",
  "AMENDMENT_SUPERSESSION_DUPLICATED",
  "AMENDMENT_TARGET_MISMATCH",
  "AMENDMENT_VOUCHER_MISSING",
  "AMENDMENT_VOUCHER_NOT_ACTIVE",
  "AMENDMENT_PRECHECK_REFUSED",
]);

const databaseGuards: Readonly<Record<string, string>> = {
  "Historical amendment has no current exact authorization": "AMENDMENT_COMMIT_AUTHORIZATION",
  "Historical amendment requires pair owner or receiving Developer": "AMENDMENT_COMMIT_PAIR_MEMBERSHIP",
  "Historical amendment voucher membership changed": "AMENDMENT_COMMIT_VOUCHER_MEMBERSHIP",
  "Historical amendment voucher result changed": "AMENDMENT_COMMIT_VOUCHER_MISMATCH",
  "Original historical voucher not retained": "AMENDMENT_COMMIT_ORIGINAL_MISSING",
  "Superseded historical journal still active": "AMENDMENT_COMMIT_SUPERSESSION",
  "Historical amendment journal not balanced": "AMENDMENT_COMMIT_JOURNAL_UNBALANCED",
  "Historical amendment entry result changed": "AMENDMENT_COMMIT_ENTRY_MISMATCH",
  "Historical amendment requires every original receipt article": "AMENDMENT_COMMIT_ARTICLE_COUNT",
  "Historical amendment receipt article changed": "AMENDMENT_COMMIT_ARTICLE_MISMATCH",
  "Historical amendment stock does not reconcile": "AMENDMENT_COMMIT_STOCK_MISMATCH",
  "Historical amendment does not exactly inverse source movement history": "AMENDMENT_COMMIT_INVERSE_MISMATCH",
  "Removed article was received again": "AMENDMENT_COMMIT_REMOVED_ARTICLE_RECEIVED",
  "Historical amendment revised receipt movement missing": "AMENDMENT_COMMIT_RECEIPT_MISSING",
  "Historical amendment sale cost does not reconcile": "AMENDMENT_COMMIT_SALE_COST_MISMATCH",
  "Linked intercompany vouchers require a coordinated reversal or update": "AMENDMENT_LINKED_VOUCHER_GUARD",
  "Linked intercompany voucher entries require coordinated changes": "AMENDMENT_LINKED_ENTRY_GUARD",
  "Phase 5 posted vouchers and their entries are immutable": "AMENDMENT_RECEIPT_GUARD",
};

const sqlStates = new Set([
  "22023",
  "23502",
  "23503",
  "23505",
  "23514",
  "25006",
  "40001",
  "40P01",
  "42501",
  "55P03",
  "57014",
  "P0001",
  "EPL01",
]);

function classifiedMessage(message: string): string | undefined {
  if (knownCodes.has(message)) return message;
  if (Object.hasOwn(databaseGuards, message)) return databaseGuards[message];
  return undefined;
}

export function safeAmendmentPrecheckCode(error: unknown): string {
  let cause = error;
  let sqlState: string | undefined;
  for (let depth = 0; depth < 4 && isRecord(cause); depth += 1) {
    const code = typeof cause.message === "string" ? classifiedMessage(cause.message) : undefined;
    if (code) return code;
    if (cause.code === "STOCK_MOVEMENT_INSUFFICIENT_QUANTITY") return "AMENDMENT_CANONICAL_INVERSE_SHORTAGE";
    if (typeof cause.code === "string" && sqlStates.has(cause.code)) sqlState = cause.code;
    cause = cause.cause;
  }
  return sqlState ? `SQLSTATE_${sqlState}` : "AMENDMENT_PRECHECK_REFUSED";
}
