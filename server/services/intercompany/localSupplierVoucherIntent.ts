import type { NormalVoucherAccount, NormalVoucherPolicy } from "./normalVoucherMatching";

export function localVoucherAccountId(value: unknown): number {
  if (typeof value !== "number" && (typeof value !== "string" || !/^\d+$/.test(value))) return 0;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : 0;
}

/**
 * An ordinary ERP voucher is not an actual transfer between companies merely
 * because a supplier is linked to Properties. Infer local intent on the server
 * for older clients that do not send localSupplierVoucher. Explicit mirrored
 * requests and single-supplier paired-payment previews keep the paired path.
 */
export function inferLocalSupplierVoucher(args: {
  companyId: number;
  voucherType: unknown;
  paymentAccountType: unknown;
  paymentAccountId: unknown;
  entries: readonly NormalVoucherAccount[];
  policies: readonly NormalVoucherPolicy[];
  mode: "preview" | "write";
  mirrorProvided: boolean;
}): boolean {
  if (
    args.mirrorProvided ||
    (args.voucherType !== "Payment" && args.voucherType !== "Receipt") ||
    (args.paymentAccountType !== "bank" && args.paymentAccountType !== "ledger") ||
    !localVoucherAccountId(args.paymentAccountId) ||
    !args.entries.length ||
    args.entries.some((entry) => !entry || !["supplier", "ledger"].includes(entry.accountType) || !localVoucherAccountId(entry.accountId))
  ) return false;
  if (args.mode === "preview" && args.voucherType === "Payment" && args.entries.length === 1) return false;
  return args.policies.some((policy) =>
    policy.relationshipType === "container_trade" &&
    policy.destinationCompanyId === args.companyId &&
    args.entries.some((entry) => entry.accountType === "supplier" &&
      localVoucherAccountId(entry.accountId) === policy.destinationSupplierId)
  );
}
