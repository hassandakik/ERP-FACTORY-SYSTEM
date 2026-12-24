/** The Net Position page with one report, as GET /api/stats/net-profit answers it. */
import type { ErpNetPositionReconciliation } from "@shared/erpNetPositionReconciliation";
import NetProfitDetails from "@/pages/netprofitdetails/NetProfitDetails";
import type { NetProfitData } from "@/pages/netprofitdetails/NetProfitDetailsTypes";
import { renderPage, type RenderPageOptions } from "../pageHarness";

export const REPORT = "/api/stats/net-profit";
const section = (accounts: NetProfitData["income"]["accounts"]) => ({
  total: accounts.reduce((sum, account) => sum + account.value, 0),
  accounts,
  breakdown: [...new Set(accounts.map((account) => account.category ?? "Other"))].map((name) => ({
    name,
    value: accounts
      .filter((account) => (account.category ?? "Other") === name)
      .reduce((sum, row) => sum + row.value, 0),
  })),
});
export const account = (id: number, code: string, category: string, value: number, name = `${category} ${id}`) => ({
  id,
  code,
  category,
  name,
  value,
});

export function report(fields: Partial<NetProfitData> = {}): NetProfitData {
  const forUs = section([
    account(1, "INV", "Inventory", 700, "Main stock"),
    account(2, "OTW", "Stock OTW", 100, "In transit"),
    account(3, "CASH", "Cash", 300, "Till"),
  ]);
  const onUs = section([account(4, "SUP", "Suppliers", 250, "Zed Traders")]);
  const income = section([
    account(5, "SALES", "Income", 1000, "Sales"),
    account(6, "SALES_REV", "Income", 990, "Sales revenue"),
    account(7, "ACCCAS", "Income", 15, "Access cash"),
    account(8, "ACCMON", "Income", 25, "Access money"),
    account(9, "SALES-RETURNS", "Income", -5, "Returns"),
  ]);
  const expenses = section([account(10, "RENT", "Expenses", 60, "Rent")]);
  return {
    totalIncome: income.total,
    totalExpenses: expenses.total,
    netProfit: income.total - expenses.total,
    forUs,
    onUs,
    income,
    expenses,
    netPosition: forUs.total - onUs.total,
    netPositionLabel: "Net Position",
    forUsTotal: forUs.total,
    onUsTotal: onUs.total,
    incomeTotal: income.total,
    expensesTotal: expenses.total,
    ...fields,
  };
}

export const reconciliation = (fields: Partial<ErpNetPositionReconciliation> = {}): ErpNetPositionReconciliation => ({
  periodicInventory: true,
  salesRevenue: 1000,
  salesCost: 600,
  stockMixingAdjustment: 0,
  postedMixingAdjustment: 0,
  mixingVoucherCount: 0,
  legacyMixingLineCount: 0,
  missingMixingDocumentCount: 0,
  offloadedUnpostedPurchaseCount: 0,
  ...fields,
});

export const openNetPosition = (options: RenderPageOptions = {}) =>
  renderPage(<NetProfitDetails />, {
    route: "/net-position",
    role: "Admin",
    ...options,
    // Company 1 is Lubumbashi, which has its own comparison.
    company: { id: 30, name: "Branch", ...options.company },
    api: (api) => {
      api.get(REPORT, report());
      api.get("/api/sales-report/summary", {
        groups: [],
        companies: [],
        totals: { itemCount: 1, totalQty: 1, totalSales: 1000, totalCost: 600, costProfit: 400 },
      });
      api.get("/api/reports/net-profit-statement/indirect-expenses", {
        total: 62,
        accounts: [
          { id: 10, code: "RENT", name: "Rent", balance: 60 },
          { id: 11, code: "FX-REVALUATION", name: "FX", balance: 2 },
        ],
        stockMixing: { voucherCount: 1, netExpense: 8 },
      });
      options.api?.(api);
    },
  });
