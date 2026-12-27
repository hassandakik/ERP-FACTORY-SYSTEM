import { requireFactoryTabAccess } from "../../../../lib/factoryAccessControl";
import {
  accountAcceptsCharge,
  accountAcceptsOffset,
  tripChargeFingerprint,
  validChargeInput,
  type TripChargeRow,
} from "../../../../routes/factory/customer-orders/loadingDispatchFinancialChargeModel";
import { fail, type Account } from "./loadingDispatchFinancialChargeHelpers";

export const loadingsAccess = requireFactoryTabAccess("factory/invoicing", "hide_invoicing_loadings_tab");
export const BASE = "/api/factory/customer-orders/:id/loading-dispatches/:dispatchId";

export function validateAccounts(input: ReturnType<typeof validChargeInput>, accounts: Account[]): void {
  const own = accounts.find((a) => a.id === input.ledgerAccountId);
  if (!own || !accountAcceptsCharge(input.kind, own.accountType)) {
    fail(400, "LEDGER_ACCOUNT_INVALID", "Select an active, visible ledger account from this Factory company");
  }
  if (input.offsetLedgerAccountId !== null) {
    const offset = accounts.find((a) => a.id === input.offsetLedgerAccountId);
    if (!offset || !accountAcceptsOffset(offset.accountType)) {
      fail(400, "OFFSET_ACCOUNT_INVALID", "Select an active company-owned payable or accrual liability account");
    }
  }
}

export function requireFingerprint(
  body: Record<string, unknown>,
  charges: TripChargeRow[],
  sourceFingerprint: string
): void {
  if (
    body.expectedChargeFingerprint !== tripChargeFingerprint(charges) ||
    body.expectedSourceFingerprint !== sourceFingerprint
  ) {
    fail(
      409,
      "FINANCIAL_PREVIEW_CHANGED",
      "Trip or charge amounts changed. Refresh the financial preview before saving"
    );
  }
}
export function bodyObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    fail(400, "INVALID_BODY", "Invalid charge request");
  }
  return value as Record<string, unknown>;
}
