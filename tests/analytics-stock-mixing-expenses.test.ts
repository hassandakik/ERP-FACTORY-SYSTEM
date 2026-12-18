import { describe, expect, it } from "vitest";
import {
  selectExpensePeriodReport,
  withExpenseParents,
  type ExpensePeriodResponse,
} from "../client/src/pages/analyticslegacy/useAnalyticsLegacyWithExpenseParents";

const stockMixing = {
  netExpense: 488.65,
  postedNetExpense: 488.66,
  voucherCount: 3,
  legacyLineCount: 2,
  missingDocumentCount: 0,
};
const period: ExpensePeriodResponse = {
  direct: { accounts: [], total: 520 },
  indirect: { accounts: [], total: 25276.51, stockMixing },
};

describe("ERP Analytics stock mixing expense presentation", () => {
  it("includes the source-backed mixing loss once in all and indirect expenses", () => {
    const all = selectExpensePeriodReport(period, "expenses");
    expect(all.operatingTotal).toBe(25796.51);
    expect(all.total).toBe(26285.16);
    expect(all.stockMixing).toEqual(stockMixing);
    expect(selectExpensePeriodReport(period, "indirect-expenses").total).toBe(25765.16);
    expect(selectExpensePeriodReport(period, "direct-expenses").total).toBe(520);
    expect(selectExpensePeriodReport(period, "direct-expenses").stockMixing).toBeUndefined();
    expect(period.indirect.total).toBe(25276.51);
  });
  it("credits a mixing gain and retains a zero-net mixing period with activity", () => {
    const revised = (netExpense: number, voucherCount = 1): ExpensePeriodResponse => ({
      ...period, indirect: { ...period.indirect, stockMixing: { ...stockMixing, netExpense, voucherCount } },
    });
    expect(selectExpensePeriodReport(revised(-155), "expenses").total).toBe(25641.51);
    expect(selectExpensePeriodReport(revised(0), "expenses").stockMixing?.netExpense).toBe(0);
    expect(selectExpensePeriodReport(revised(0, 0), "expenses").stockMixing).toBeUndefined();
  });
  it("preserves supplemental evidence when filtering the duplicate ledger account", () => {
    const indirect = withExpenseParents({
      accounts: [
        { id: 1, code: "SHOP", name: "Shop", debit: 25276.51, credit: 0, balance: 25276.51 },
        { id: 2, code: "STOCK_ADJUSTMENT", name: "Stock Adjustment (Production/Consumption)", debit: 643.66, credit: 155, balance: 488.66 },
      ],
      total: 25765.17,
      stockMixing,
    }, []);
    expect(indirect.total).toBe(25276.51);
    expect(indirect.accounts.map(a => a.id)).toEqual([1]);
    expect(selectExpensePeriodReport({ ...period, indirect }, "expenses").total).toBe(26285.16);
  });
  it("includes the all-time inventory basis and pending settlement exactly once", () => {
    const pending: ExpensePeriodResponse = {
      ...period, indirect: { ...period.indirect, inventoryCostBasisExpense: 17.85, pendingSupplierSettlementExpense: 1132.50 },
    };
    const all = selectExpensePeriodReport(pending, "expenses");
    expect(all.total).toBe(27435.51);
    expect(all.operatingTotal).toBe(25796.51);
    expect(all.managementAdjustments.map(row => row.amount)).toEqual([1132.50, 17.85]);
    expect(all.stockAdjustmentExpense).toBe(506.50);
    expect(all.otherManagementAdjustments.map(row => row.amount)).toEqual([1132.50]);
    const posted: ExpensePeriodResponse = {
      ...pending, indirect: { ...pending.indirect, total: 26409.01, pendingSupplierSettlementExpense: undefined },
    };
    expect(selectExpensePeriodReport(posted, "expenses").total).toBe(27435.51);
    expect(selectExpensePeriodReport(posted, "expenses").managementAdjustments.map(row => row.amount)).toEqual([17.85]);
    expect(selectExpensePeriodReport(posted, "expenses").otherManagementAdjustments).toEqual([]);
    expect(selectExpensePeriodReport(pending, "direct-expenses").total).toBe(520);
    expect(selectExpensePeriodReport(pending, "direct-expenses").managementAdjustments).toEqual([]);
  });
  it("distinguishes an unavailable cost basis from a real zero and supports valuation gains", () => {
    const updated = (inventoryCostBasisExpense: number | null): ExpensePeriodResponse => ({
      ...period, indirect: { ...period.indirect, inventoryCostBasisExpense },
    });
    expect(selectExpensePeriodReport(updated(null), "expenses").inventoryCostBasisUnavailable).toBe(true);
    expect(selectExpensePeriodReport(updated(0), "expenses").inventoryCostBasisUnavailable).toBe(false);
    expect(selectExpensePeriodReport(updated(-17.85), "expenses").total).toBe(26267.31);
    expect(selectExpensePeriodReport(updated(-17.85), "expenses").stockAdjustmentExpense).toBe(470.80);
  });
  it("does not change companies or dates without supplemental mixing evidence", () => {
    expect(selectExpensePeriodReport({
      direct: period.direct, indirect: { accounts: [], total: 25276.51 },
    }, "expenses").total).toBe(25796.51);
  });
});
