import type { SystemAccountDefinition } from "./systemAccountsTypes";

export const PREPAID_EXPENSE_ACCOUNT_CODE = "PREPAID_EXPENSES";

export const PREPAID_EXPENSE_ACCOUNT = {
  code: PREPAID_EXPENSE_ACCOUNT_CODE,
  name: "Prepaid Expenses (General)",
  accountType: "Asset",
  subType: "Current Asset",
  required: true,
  purpose: "General prepaid expense balances released by monthly split voucher journals.",
} satisfies SystemAccountDefinition;

const legacyNames = new Set(["prepaid expenses", "prepaid expense"]);

export function isGeneralPrepaidLegacyName(name: string) {
  return legacyNames.has(name.trim().toLowerCase());
}

export function isUsableGeneralPrepaidAccount(account: {
  code: string;
  sub_type: string | null;
  account_type: string;
  active: boolean;
  deleted: boolean;
  posting_leaf: boolean;
}) {
  return (
    account.active &&
    !account.deleted &&
    account.posting_leaf &&
    account.account_type === "Asset" &&
    !account.code.toUpperCase().startsWith("SP-") &&
    !(account.sub_type ?? "").toLowerCase().startsWith("sp_")
  );
}

/** Workspace rows have already been filtered to active, non-deleted posting leaves. */
export function defaultGeneralPrepaidAccountId(
  ledgers: { id: number; code: string; name: string; accountType: string; subType: string | null }[]
): number | null {
  const eligible = ledgers.filter((ledger) =>
    isUsableGeneralPrepaidAccount({
      code: ledger.code,
      sub_type: ledger.subType,
      account_type: ledger.accountType,
      active: true,
      deleted: false,
      posting_leaf: true,
    })
  );
  const canonical = eligible.find((ledger) => ledger.code === PREPAID_EXPENSE_ACCOUNT_CODE);
  if (canonical) return canonical.id;
  const byName = eligible.filter((ledger) => ledger.name === PREPAID_EXPENSE_ACCOUNT.name);
  if (byName.length === 1) return byName[0].id;
  const legacy = eligible.filter((ledger) => isGeneralPrepaidLegacyName(ledger.name));
  return legacy.length === 1 ? legacy[0].id : null;
}
