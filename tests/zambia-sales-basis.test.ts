import { expect, it } from "vitest";
import {
  salesProfitBridge,
  comparisonRows,
} from "../client/src/pages/netprofitdetails/erpNetPositionSalesProfitBridge";
import { selectExpensePeriodReport } from "../client/src/pages/analyticslegacy/useAnalyticsLegacyWithExpenseParents";
const report = { totalSales: 77468.7, totalCost: 59565.02, costProfit: 17903.68 };
const expenses = selectExpensePeriodReport(
  { direct: { accounts: [], total: 0 }, indirect: { accounts: [], total: 17918.68 } },
  "indirect-expenses"
);
const adjustments = { accessCash: 458.91, unrealizedFx: -710.61, postedSales: 77468.73, salesReturns: -45.6 };
const position = { whatWeHave: 391374.15, whatWeOwe: 391686.42, zambiaAdjustments: adjustments };
it("uses the ledger sales amount once and deducts only the return margin", () => {
  const result = salesProfitBridge(report, expenses, position, false);
  expect(result.totals.costProfit).toBe(17903.71);
  expect(result.zambiaNetDeductions).toBe(18215.98);
  expect(result.otherDifference).toBe(0);
  expect(result.netPosition).toBe(-312.27);
  expect(result.incomeRows.find((r) => r.label === "Sales returns and allowances")?.value).toBe(-45.6);
});
it("preserves real discrepancies and signed reversals in a date range", () => {
  const period = { ...position, zambiaAdjustments: { ...adjustments, salesReturns: 45.6 } };
  const result = salesProfitBridge(report, expenses, period, false);
  expect(result.otherDifference).toBe(-91.2);
  expect(comparisonRows({ ...result, difference: result.difference ?? 0 }, period, "2026-12-14", false)).toContainEqual(
    ["Remaining difference", -91.2]
  );
});
it("uses the report when the sales account is unavailable and respects a zero posting", () => {
  const fallback = { ...adjustments, postedSales: undefined };
  expect(salesProfitBridge(report, expenses, { ...position, zambiaAdjustments: fallback }, false).totals).toEqual(
    report
  );
  expect(
    salesProfitBridge(report, expenses, { ...position, zambiaAdjustments: { ...adjustments, postedSales: 0 } }, false)
      .totals.totalSales
  ).toBe(0);
});
