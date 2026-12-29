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
  if (
    !Number.isSafeInteger(companyId) ||
    companyId > 2147483647 ||
    !Number.isSafeInteger(accountId) ||
    accountId > 2147483647
  )
    return null;
  const type = match[2] === "fixed-asset" ? "fixedAsset" : match[2];
  return { companyId, type, accountId, key: globalLedgerAccountKey(companyId, type, accountId) };
}

export interface GlobalLedgerGroup {
  id: string;
  name: string;
}

export interface GlobalLedgerPin {
  position?: number;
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
  return (
    typeof value === "string" &&
    value.length === 36 &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value)
  );
}

export function compareGlobalLedgerNames(left: string, right: string): number {
  return left.localeCompare(right, undefined, { sensitivity: "base", numeric: true });
}

export function globalLedgerAccountMatches(
  search: string,
  account: {
    name: string;
    code: string;
    type: string;
    balance: number | string;
    balanceSide?: string | null;
    sourceCompanyName: string;
    groupName?: string | null;
  },
  formattedAmount: string
): boolean {
  const amount = Number(account.balance);
  const values = [
    account.name,
    account.code,
    account.type,
    account.sourceCompanyName,
    account.groupName ?? "Ungrouped",
    account.balance,
    Number.isFinite(amount) ? Math.abs(amount).toFixed(2) : "",
    formattedAmount,
    account.balanceSide,
    account.balanceSide === "Cr" ? "Credit" : account.balanceSide === "Dr" ? "Debit" : "",
  ];
  return (
    searchAny(search, ...values) ||
    search
      .trim()
      .split(/\s+/)
      .every((word) => searchAny(word, ...values))
  );
}

/** Group headings are not selectable accounts in the Add Account popup.
 * Explicit groups and legacy parents both count. IDs are company-local; call
 * this for one company's catalog at a time. Never use it to discard saved pins.
 */
export function getGlobalLedgerCatalogGroupIds(
  accounts: readonly {
    type: string;
    accountId: number;
    subType?: string | null;
    parentId?: number | null;
  }[]
): Set<number> {
  const groups = new Set<number>();
  for (const account of accounts) {
    if (account.type !== "ledger") continue;
    if (account.subType?.trim().toLowerCase() === "group") groups.add(account.accountId);
    if (typeof account.parentId === "number" && Number.isSafeInteger(account.parentId) && account.parentId > 0) {
      groups.add(account.parentId);
    }
  }
  return groups;
}

/** Only actual zero balances are hidden. Unknown or malformed balances must
 * not be silently treated as zero. This is a view filter, not an accounting rule.
 */
export function isGlobalLedgerZeroBalance(value: unknown): boolean {
  if (typeof value === "number") return value === 0;
  return typeof value === "string" && value.trim() !== "" && Number(value) === 0;
}

export function filterGlobalLedgerZeroBalances<T extends { balance: unknown }>(
  accounts: readonly T[],
  showZero: boolean
): T[] {
  return accounts.filter((account) => showZero || !isGlobalLedgerZeroBalance(account.balance));
}

export interface LedgerPlacement {
  anchor: string;
  after: boolean;
  initialOrder: string[];
}

/** Keep unseen pins in order. The initial A–Z list only seeds unranked pins. */
export function placeLedgerPin(saved: string[], members: Set<string>, moving: string, placement: LedgerPlacement) {
  const keys = [...new Set([...saved, ...placement.initialOrder])].filter((key) => key !== moving && members.has(key));
  const index = keys.indexOf(placement.anchor);
  if (index < 0) return null;
  keys.splice(index + Number(placement.after), 0, moving);
  return keys;
}
