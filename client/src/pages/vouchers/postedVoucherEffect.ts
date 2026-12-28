// What the voucher open for editing has already moved on each account. Account balances
// include it, so a figure for "after saving" takes it back before adding the typed lines.
type Amount = string | number | null | undefined;

const ACCOUNT_FIELDS = {
  bank: "bankAccountId",
  ledger: "ledgerAccountId",
  supplier: "supplierId",
  factorySupplier: "factorySupplierId",
  employee: "employeeId",
  fixedAsset: "fixedAssetId",
  customer: "customerId",
} as const;

type AccountField = (typeof ACCOUNT_FIELDS)[keyof typeof ACCOUNT_FIELDS];

type PostedEntry = Partial<Record<AccountField, number | null>> & { debitAmount?: Amount; creditAmount?: Amount };

interface PostedVoucher {
  optional?: boolean | null;
  entries?: readonly PostedEntry[] | null;
}

/** USD the voucher has posted to one account, debit positive. */
export type PostedEffect = (accountType: string, accountId: number) => number;

export const nothingPosted: PostedEffect = () => 0;

/** Nothing for a new voucher, and nothing for an optional one: it is a draft outside the ledger. */
export function postedVoucherEffect(voucher: PostedVoucher | null | undefined): PostedEffect {
  // Stock transfer details can carry `entries` in another shape.
  if (!voucher || voucher.optional || !Array.isArray(voucher.entries)) return nothingPosted;
  const entries: readonly PostedEntry[] = voucher.entries;
  return (accountType, accountId) => {
    if (!(accountType in ACCOUNT_FIELDS)) return 0;
    const field = ACCOUNT_FIELDS[accountType as keyof typeof ACCOUNT_FIELDS];
    return entries
      .filter((entry) => entry[field] === accountId)
      .reduce((sum, entry) => sum + (Number(entry.debitAmount) || 0) - (Number(entry.creditAmount) || 0), 0);
  };
}
