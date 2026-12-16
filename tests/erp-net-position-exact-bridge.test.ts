import { describe, expect, it } from "vitest";
import { matchUnchangedPosEditLines } from "../server/services/pos/edit/unchangedPosEditLines";
import {
  calculateErpOperatingBridge,
  differenceErpReconciliation,
  type ErpNetPositionReconciliation,
} from "../shared/erpNetPositionReconciliation";
import { defined } from "@shared/defined";
const opening: ErpNetPositionReconciliation = {
  periodicInventory: true,
  salesRevenue: 0,
  salesCost: 0,
  salesInventoryCost: 0,
  stockMixingAdjustment: 0,
  postedMixingAdjustment: 0,
  mixingVoucherCount: 0,
  legacyMixingLineCount: 0,
  missingMixingDocumentCount: 0,
  offloadedUnpostedPurchaseCount: null,
  capitalizedReceiptCharges: 0,
  linkedReceiptValuationDifference: 0,
  inventoryExcludedAnomalyValue: 1.19,
};
describe("ERP signed inventory movement bridge", () => {
  it("counts stock loss once and capitalized duties/transport once", () => {
    const closing = {
      ...opening,
      salesRevenue: 87460,
      salesCost: 73262.37,
      salesInventoryCost: 73262.29,
      stockMixingAdjustment: -304.35,
      postedMixingAdjustment: -304.34,
      capitalizedReceiptCharges: 39600,
      linkedReceiptValuationDifference: -0.8,
      inventoryExcludedAnomalyValue: -0.27,
    };
    const period = defined(
      differenceErpReconciliation(closing, opening),
      "differenceErpReconciliation(closing, opening)"
    );
    const result = calculateErpOperatingBridge(period, {
      incomeTotal: 87460,
      expensesTotal: 46418,
      netPosition: 7076.02,
    });
    expect(result.operatingResult).toBe(7379.63);
    expect(result.salesCostBasisDifference).toBe(0.08);
    expect(result.receiptValuationDifference).toBe(-0.8);
    expect(result.inventoryExclusionEffect).toBe(1.46);
    expect(result.otherBalanceSheetMovements).toBe(0);
  });
  it("explains salary advances recovered through payroll deductions once, also over a dated range", () => {
    // Salary 1000 gross: 850 paid in cash (expense), 150 recovered from an advance.
    const closing = { ...opening, advanceDeductionEffect: -400 };
    const start = { ...opening, advanceDeductionEffect: -250 };
    const period = defined(differenceErpReconciliation(closing, start), "differenceErpReconciliation(closing, start)");
    const result = calculateErpOperatingBridge(period, { incomeTotal: 0, expensesTotal: 850, netPosition: -1000 });
    expect(result.advanceDeductionEffect).toBe(-150);
    expect(result.otherBalanceSheetMovements).toBe(0);
  });
  it("does not count exact movement differences again when the complete basis already includes them", () => {
    const result = calculateErpOperatingBridge(
      {
        ...opening,
        salesRevenue: 100,
        salesCost: 50,
        salesInventoryCost: 49,
        linkedReceiptValuationDifference: -2,
        inventoryCostBasisDifference: -1,
      },
      { incomeTotal: 100, expensesTotal: 0, netPosition: 49 }
    );
    expect(result.salesCostBasisDifference).toBe(0);
    expect(result.receiptValuationDifference).toBe(0);
    expect(result.inventoryExclusionEffect).toBe(0);
    expect(result.otherBalanceSheetMovements).toBe(0);
  });
});

describe("ERP price-only edits retain the original booked issue", () => {
  const a = { id: 1, stockItemId: 10, quantity: "2", valueMoved: "95.42" };
  const b = { id: 2, stockItemId: 20, quantity: "1", valueMoved: "23.11" };
  it("preserves unaffected lines when a different line changes", () => {
    const priceOnly = { id: 1, stockItemId: 10, quantity: 2, sellingPrice: 80 };
    const replaced = { id: 2, stockItemId: 30, quantity: 1, sellingPrice: 40 };
    const matched = matchUnchangedPosEditLines([a, b], [priceOnly, replaced], false);
    expect(matched.get(priceOnly)?.valueMoved).toBe("95.42");
    expect(matched.has(replaced)).toBe(false);
    expect(matchUnchangedPosEditLines([a, b], [priceOnly, replaced], true).size).toBe(0);
  });
  it("does not guess a historical cost for ambiguous or legacy issues", () => {
    const priceOnly = { stockItemId: 10, quantity: 2, sellingPrice: 80 };
    expect(matchUnchangedPosEditLines([a, { ...a, id: 3 }], [priceOnly], false).size).toBe(0);
    expect(matchUnchangedPosEditLines([a, { ...b, valueMoved: null }], [priceOnly], false).size).toBe(0);
  });
});
