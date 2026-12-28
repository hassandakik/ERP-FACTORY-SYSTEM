/** Which suppliers the directory lists and what its totals count. Balances are Cr positive: we owe the supplier. */
import { searchIncludes } from "@shared/searchNormalization";

/** True when a balance shows as 0.00. A missing balance is unknown, not zero. */
export function isZeroBalance(balance: number | string | null | undefined): boolean {
  return balance != null && Math.round(Math.abs(Number(balance)) * 100) === 0;
}

/** Which side of the balance the list is narrowed to, chosen on the We Owe and Owed to Us cards. */
export type SupplierBalanceSide = "all" | "weOwe" | "owedToUs";

function isOnSide(balance: number, side: SupplierBalanceSide): boolean {
  if (side === "all") return true;
  return !isZeroBalance(balance) && (side === "weOwe" ? Number(balance) > 0 : Number(balance) < 0);
}

/**
 * The suppliers to list, by name. Searching looks through every supplier, so a
 * new one without a balance is still found; hiddenZeroCount is how many the
 * zero-balance filter left out.
 */
export function visibleSuppliers<T extends { legalName: string; balance: number }>(
  suppliers: T[],
  { search, hideZero, side = "all" }: { search: string; hideZero: boolean; side?: SupplierBalanceSide }
): { rows: T[]; hiddenZeroCount: number } {
  const query = search.trim();
  const onSide = suppliers.filter((supplier) => isOnSide(supplier.balance, side));
  const matches = query ? onSide.filter((supplier) => searchIncludes(supplier.legalName, query)) : onSide;
  const rows = hideZero && !query ? matches.filter((supplier) => !isZeroBalance(supplier.balance)) : [...matches];
  return {
    rows: rows.sort((a, b) => a.legalName.localeCompare(b.legalName)),
    hiddenZeroCount: matches.length - rows.length,
  };
}

/** What we owe and what suppliers owe us, kept apart; net is the first less the second. */
export function supplierBalanceSides(suppliers: { balance: number }[]): {
  weOwe: number;
  owedToUs: number;
  net: number;
} {
  let weOwe = 0;
  let owedToUs = 0;
  for (const supplier of suppliers) {
    const balance = Number(supplier.balance || 0);
    if (balance > 0) weOwe += balance;
    else owedToUs -= balance;
  }
  return { weOwe, owedToUs, net: weOwe - owedToUs };
}
