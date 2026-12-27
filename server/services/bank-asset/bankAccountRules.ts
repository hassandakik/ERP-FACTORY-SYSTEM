export class BankAccountRouteError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string
  ) {
    super(message);
  }
}

export const BANK_LINKED_LEDGER_CHANGE_REFUSED_CODE = "BANK_LINKED_LEDGER_CHANGE_REFUSED" as const;
export const BANK_LINKED_LEDGER_CHANGE_REFUSED_MESSAGE =
  "This bank account or its linked ledger already has voucher entries, so the linked ledger cannot be changed.";
export const BANK_ACCOUNT_DELETE_HAS_OPENING_CODE = "BANK_ACCOUNT_HAS_OPENING" as const;
export const BANK_ACCOUNT_DELETE_HAS_OPENING_MESSAGE =
  "Cannot delete bank account: it has a non-zero opening balance. Move the balance with a journal entry first, or deactivate it instead.";
export const BANK_ACCOUNT_DELETE_HAS_LINES_CODE = "BANK_ACCOUNT_HAS_ENTRIES" as const;

export function bankRouteErrorBody(error: BankAccountRouteError) {
  return error.code ? { message: error.message, code: error.code } : { message: error.message };
}

export const BANK_ACCOUNT_ADMIN_ROLES = ["Admin", "Owner"] as const;

export function validateLinkedLedger(linkedLedger: { accountType: string } | undefined) {
  if (!linkedLedger) throw new BankAccountRouteError(400, "Linked ledger account not found");
  if (linkedLedger.accountType !== "Bank" && linkedLedger.accountType !== "Cash") {
    throw new BankAccountRouteError(400, `Linked ledger must be Bank or Cash type. Found: ${linkedLedger.accountType}`);
  }
}
