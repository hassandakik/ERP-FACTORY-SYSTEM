import { searchAny } from "./searchNormalization";

/** Only the ordinary ERP, Properties and Supplier Partner workspaces participate. */
export function isGlobalLedgerCompanyType(type: unknown): boolean {
  return type === "erp" || type === "properties" || type === "supplier_partner";
}

export function globalLedgerAccountKey(companyId: number, type: string, accountId: number): string {
  return [companyId, type === "fixed-asset" ? "fixedAsset" : type, accountId].join(":");
}

export function parseGlobalLedgerAccountKey(value: unknown) {
  if (typeof value !== "string") return null;
  const match = /^([1-9]\d*):(ledger|supplier|bank|fixedAsset|fixed-asset|employee|customer):([1-9]\d*)$/.exec(value);
  if (!match || match[0] !== value) return null;
  const companyId = Number(match[1]);
  const accountId = Number(match[3]);
  if (!Number.isSafeInteger(companyId) || companyId > 2147483647 ||
      !Number.isSafeInteger(accountId) || accountId > 2147483647) return null;
  const type = match[2] === "fixed-asset" ? "fixedAsset" : match[2];
  return { companyId, type, accountId, key: globalLedgerAccountKey(companyId, type, accountId) };
}

export interface GlobalLedgerGroup {
  id: string;
  name: string;
}

export interface GlobalLedgerPin {
  accountKey: string;
  groupId: string | null;
}

export interface GlobalLedgerSelections {
  pins: GlobalLedgerPin[];
  groups: GlobalLedgerGroup[];
}

export type GlobalLedgerGroupAction =
  | { action: "create"; name: string }
  | { action: "rename"; groupId: string; name: string }
  | { action: "remove"; groupId: string };

export function isGlobalLedgerGroupId(value: unknown): value is string {
  return typeof value === "string" && value.length === 36 &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value);
}

export function compareGlobalLedgerNames(left: string, right: string): number {
  return left.localeCompare(right, undefined, { sensitivity: "base", numeric: true });
}

export function globalLedgerAccountMatches(
  search: string,
  account: { name: string; code: string; type: string; balance: number | string; balanceSide?: string | null; sourceCompanyName: string; groupName?: string | null },
  formattedAmount: string,
): boolean {
  const amount = Number(account.balance);
  const values = [
    account.name, account.code, account.type, account.sourceCompanyName, account.groupName ?? "Ungrouped",
    account.balance, Number.isFinite(amount) ? Math.abs(amount).toFixed(2) : "", formattedAmount,
    account.balanceSide, account.balanceSide === "Cr" ? "Credit" : account.balanceSide === "Dr" ? "Debit" : "",
  ];
  return searchAny(search, ...values) ||
    search.trim().split(/\s+/).every(word => searchAny(word, ...values));
}
