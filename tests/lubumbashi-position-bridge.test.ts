import { expect, it } from "vitest";
import {
  differenceErpReconciliation,
  type ErpNetPositionReconciliation,
  type LubumbashiBasis,
} from "../shared/erpNetPositionReconciliation";
import {
  comparisonRows,
  salesProfitBridge,
  bridgeExplanation,
} from "../client/src/pages/netprofitdetails/erpNetPositionSalesProfitBridge";
import { selectExpensePeriodReport } from "../client/src/pages/analyticslegacy/useAnalyticsLegacyWithExpenseParents";

const basis: LubumbashiBasis = {
  stock: 10,
  accounts: -5,
  income: 100,
  landed: 70,
  worker: 4,
  rent: 3,
  capital: 10,
  transfers: 2,
  controls: 1,
  imbalance: 1,
  missingLedger: -8,
  unassigned: -1,
  excludedGc: 0,
};
const snapshot = (lubumbashiBasis?: LubumbashiBasis): ErpNetPositionReconciliation => ({
  lubumbashiBasis,
  periodicInventory: true,
  salesRevenue: 0,
  salesCost: 0,
  stockMixingAdjustment: 0,
  postedMixingAdjustment: 0,
  mixingVoucherCount: 0,
  legacyMixingLineCount: 0,
  missingMixingDocumentCount: 0,
  offloadedUnpostedPurchaseCount: null,
});
function report(source: LubumbashiBasis | undefined, from?: string, extra = 0) {
  const indirect = selectExpensePeriodReport(
    {
      direct: { accounts: [], total: 0 },
      indirect: {
        accounts: [],
        total: 10,
        inventoryCostBasisExpense: from ? undefined : 3,
        stockMixing: {
          netExpense: 2,
          postedNetExpense: 2,
          voucherCount: 1,
          legacyLineCount: 0,
          missingDocumentCount: 0,
        },
      },
    },
    "indirect-expenses"
  );
  const data = {
    whatWeHave: (from ? 31 : 35) + extra,
    whatWeOwe: 3,
    assets: [
      { name: "Inventory", value: from ? 12 : 22 },
      { name: "Stock OTW", value: -4 },
      { name: "Worker Advances", value: from ? 0 : 2 },
      { name: "Prepaid Rent", value: from ? 0 : 1 },
    ],
    liabilities: [{ name: "Intercompany", value: 3 }],
    lubumbashi: { basis: source },
    opening: from ? -1 : undefined,
    closing: from ? 27 + extra : undefined,
  };
  const b = salesProfitBridge({ totalSales: 100, totalCost: 60, costProfit: 40 }, indirect, data, false);
  if (b.difference === undefined) throw new Error("Expected a complete comparison");
  return {
    rows: Object.fromEntries(comparisonRows({ ...b, difference: b.difference }, data, from, false)),
    note: bridgeExplanation(data, false),
  };
}
const change = differenceErpReconciliation(
  snapshot({ ...basis, income: 200, landed: 140 }),
  snapshot(basis)
)?.lubumbashiBasis;
it("explains the all-time balance without deducting GC or mixing twice", () => {
  const { rows } = report(basis);
  expect(rows["GC movement excluded before Dec 9"]).toBeUndefined();
  expect(rows["Opening Balance Net Position"]).toBe(5);
  expect(rows["Stock adjustment"]).toBe(-2);
  expect(rows["Remaining difference"]).toBe(0);
});
it("keeps Dec 9 management zero separate from the book close", () => {
  const { rows } = report(change, "2026-12-09");
  expect(rows["Management opening on Dec 9, 2026"]).toBe(0);
  expect(rows["Accounting balance at Dec 8 close"]).toBe(-1);
  expect(rows["Management balance"]).toBe(28);
  expect(rows["Accounting Net Position at the end"]).toBe(27);
  expect(rows["Remaining difference"]).toBe(0);
});
it("preserves a new discrepancy and never resets other periods", () => {
  const { rows } = report(change, "2026-12-15", 0.01);
  expect(rows["Remaining difference"]).toBe(0.01);
  expect(rows["Net Position at the start"]).toBe(-1);
  expect(rows["Management balance"]).toBeUndefined();
});
it("leaves missing snapshot sources unresolved", () => {
  const missing = differenceErpReconciliation(snapshot(basis), snapshot())?.lubumbashiBasis;
  expect(missing).toBeUndefined();
  const { rows, note } = report(missing, "2026-12-09", 1);
  expect(note).toContain("unresolved");
  expect(rows["Remaining difference"]).toBe(1);
});
