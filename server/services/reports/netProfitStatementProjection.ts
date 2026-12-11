import type { computeStats } from "../../routes/net-profit-excel-sheets/netProfitExcelSheets";

export const NET_PROFIT_STATEMENT_BASIS = "net-profit-statement-canonical-v1";

type Stats = ReturnType<typeof computeStats>;
type Scope = {
  companyId: number;
  startDate: string | null;
  endDate: string | null;
  capturedAt: string;
  netPosition: number;
};

const rows = (details: Array<{ id: number; name: string; debit: number; credit: number; balance: number }>) =>
  details.map((row) => ({ ...row, code: "" }));

/** Minimal JSON contract shared by the normal Net Profit and Analytics screens. */
export function projectNetProfitStatement(stats: Stats, scope: Scope) {
  const purchases = rows(stats.purchaseDetails);
  const directExpenses = rows(stats.directExpDetails);
  const directIncomes = rows(stats.directIncDetails);
  const indirectExpenses = rows(stats.indirectExpDetails);
  const indirectIncomes = rows(stats.indirectIncDetails);
  return {
    basisVersion: NET_PROFIT_STATEMENT_BASIS,
    companyId: scope.companyId,
    currency: "USD" as const,
    startDate: scope.startDate,
    endDate: scope.endDate,
    capturedAt: scope.capturedAt,
    netPosition: scope.netPosition,
    leftPane: {
      openingStock: { value: stats.openingSt },
      purchaseAccounts: { total: stats.purchaseTotal, accounts: purchases, count: purchases.length },
      directExpenses: { total: stats.directExpTotal, accounts: directExpenses, count: directExpenses.length },
      tradingTotal: stats.openingSt + stats.purchaseTotal + stats.directExpTotal,
      grossProfit: stats.grossProfit,
      indirectExpenses: { total: stats.indirectExpTotal, accounts: indirectExpenses, count: indirectExpenses.length },
      netProfit: stats.netProfit,
    },
    rightPane: {
      salesAccounts: { total: stats.salesTotal },
      directIncomes: { total: stats.directIncTotal, accounts: directIncomes, count: directIncomes.length },
      closingStock: { value: stats.closingSt },
      tradingTotal: stats.salesTotal + stats.directIncTotal + stats.closingSt,
      grossProfitBf: stats.grossProfit,
      indirectIncomes: { total: stats.indirectIncTotal, accounts: indirectIncomes, count: indirectIncomes.length },
      total: stats.totalIncome + stats.closingSt,
    },
  };
}
