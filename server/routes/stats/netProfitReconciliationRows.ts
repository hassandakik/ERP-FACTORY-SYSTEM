// Extracted from ./statsNetProfitRoutes.ts
import { readErpNetPositionReconciliation } from "../../services/stats/erpNetPositionReconciliation";
import { type NetPositionAccount } from "../../netPositionHelper";
import { expenseCategory } from "../../services/accounting/account/accountClassification";
import { plusMoney } from "../../lib/money";

/** Use the same final rows in dashboard breakdowns and exported subtotals. */
export function rebuildBreakdown(
  accounts: NetPositionAccount[],
  breakdown: { name: string; value: number }[],
  round2: (value: number) => number
) {
  const sums = new Map<string, number>();
  for (const row of accounts) sums.set(row.category, plusMoney(sums.get(row.category) ?? 0, row.value));
  breakdown.splice(
    0,
    breakdown.length,
    ...[...sums]
      .filter(([, value]) => value !== 0)
      .map(([name, value]) => ({ name, value: round2(value) }))
      .sort((a, b) => b.value - a.value)
  );
}

/** Show source-backed operating/mixing evidence, without adding a second
 * inventory adjustment to the balance sheet. */
export async function readNetProfitErpReconciliation(p: {
  companyId: number;
  toDate: string | null | undefined;
  businessToday: string;
  ledgerStock: boolean;
  companyAccounts: { id: number; accountType: string; subType: string | null }[];
  excludedFromExpenses: Set<number>;
  inventoryExcludedAnomalyValue: number | undefined;
}) {
  const { companyId, toDate } = p;
  return {
    ...(await readErpNetPositionReconciliation(
      companyId,
      toDate || p.businessToday,
      !p.ledgerStock,
      !toDate,
      p.companyAccounts
        .filter((acc) => expenseCategory(acc.accountType, acc.subType) && !p.excludedFromExpenses.has(acc.id))
        .map((acc) => acc.id)
    )),
    inventoryExcludedAnomalyValue: toDate ? p.inventoryExcludedAnomalyValue : undefined,
  };
}

export function buildSpPosProfitPeriodStartDate(
  toDate: string | null,
  businessToday: string,
  spPosProfitBaselineDate: string | null
) {
  const spPosProfitAsOfDate = toDate || businessToday;
  const monthStart = `${spPosProfitAsOfDate.slice(0, 7)}-01`;
  const spPosProfitPeriodStartDate =
    spPosProfitBaselineDate && spPosProfitBaselineDate > monthStart ? spPosProfitBaselineDate : monthStart;
  return { spPosProfitPeriodStartDate, spPosProfitAsOfDate };
}

export function mergeStockAccounts(forUsAccounts: NetPositionAccount[], round2: (value: number) => number) {
  // ── Merge stock accounts into one combined Inventory line ────────────────
  // "Stock In Hand (Inventory)" (computed from inventory table) and ledger
  // accounts like "Stock on Floor" (accountType: Asset) represent the same
  // physical stock and should appear as a single line in the breakdown.
  const isStockEntry = (a: NetPositionAccount) => {
    const nl = (a.name || "").toLowerCase();
    const cat = (a.category || "").toLowerCase();
    return cat === "inventory" || nl.includes("stock in hand") || nl.includes("stock on floor");
  };
  const stockEntries = forUsAccounts.filter(isStockEntry);
  if (stockEntries.length > 1) {
    const combined = round2(stockEntries.reduce((s: number, a) => plusMoney(s, a.value), 0));
    for (let i = forUsAccounts.length - 1; i >= 0; i--) {
      if (isStockEntry(forUsAccounts[i])) forUsAccounts.splice(i, 1);
    }
    if (combined !== 0) {
      forUsAccounts.push({
        name: "Stock In Hand / Stock on Floor",
        code: "COMPUTED",
        value: combined,
        category: "Inventory",
      });
    }
  } else if (stockEntries.length === 1 && stockEntries[0].name !== "Stock In Hand / Stock on Floor") {
    stockEntries[0].name = "Stock In Hand / Stock on Floor";
  }
}
