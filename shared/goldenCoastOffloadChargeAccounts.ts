import { LINKED_LOCAL_CHARGE_CREDIT_TYPES } from "./linkedLocalChargeAccounts";

// Local landed costs may be paid now or owed to a lender/payable account.
// Internal stock and clearing roles must never be used to fund new charges.
export const GC_OFFLOAD_CHARGE_CREDIT_TYPES = new Set([
  ...LINKED_LOCAL_CHARGE_CREDIT_TYPES,
  "Accounts Payable",
]);
const internalSubTypes = new Set(["sp_goods_otw", "sp_stock", "sp_prepaid_expenses", "sp_otw_clearing", "sp_cost_clearing"]);

export function isGoldenCoastOffloadChargeAccount(account: {
  accountType?: string | null;
  subType?: string | null;
  active?: boolean | null;
  deletedAt?: unknown;
}): boolean {
  return account.active === true && !account.deletedAt &&
    GC_OFFLOAD_CHARGE_CREDIT_TYPES.has(account.accountType ?? "") &&
    !internalSubTypes.has(account.subType ?? "");
}
