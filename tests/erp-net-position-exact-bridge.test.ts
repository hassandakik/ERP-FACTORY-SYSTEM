import { describe, expect, it } from "vitest";
import { calculateErpOperatingBridge, differenceErpReconciliation, type ErpNetPositionReconciliation } from "../shared/erpNetPositionReconciliation";
const opening: ErpNetPositionReconciliation = {
  periodicInventory: true, salesRevenue: 0, salesCost: 0, salesInventoryCost: 0,
  stockMixingAdjustment: 0, postedMixingAdjustment: 0, mixingVoucherCount: 0,
  legacyMixingLineCount: 0, missingMixingDocumentCount: 0, offloadedUnpostedPurchaseCount: null,
  capitalizedReceiptCharges: 0, linkedReceiptValuationDifference: 0, inventoryExcludedAnomalyValue: 1.19,
};
describe("ERP signed inventory movement bridge", () => {
  it("counts stock loss once and capitalized duties/transport once", () => {
    const closing = {...opening, salesRevenue: 87460, salesCost: 73262.37, salesInventoryCost: 73262.29,
      stockMixingAdjustment: -304.35, postedMixingAdjustment: -304.34, capitalizedReceiptCharges: 39600,
      linkedReceiptValuationDifference: -0.80, inventoryExcludedAnomalyValue: -0.27};
    const period = differenceErpReconciliation(closing, opening)!;
    const result = calculateErpOperatingBridge(period,{incomeTotal:87460, expensesTotal:46418, netPosition:7076.02});
    expect(result.operatingResult).toBe(7379.63);
    expect(result.salesCostBasisDifference).toBe(0.08);
    expect(result.receiptValuationDifference).toBe(-0.80);
    expect(result.inventoryExclusionEffect).toBe(1.46);
    expect(result.otherBalanceSheetMovements).toBe(0);
  });
  it("does not count exact movement differences again when the complete basis already includes them", () => {
    const result=calculateErpOperatingBridge({...opening,salesRevenue:100,salesCost:50,salesInventoryCost:49,
      linkedReceiptValuationDifference:-2,inventoryCostBasisDifference:-1}, {incomeTotal:100,expensesTotal:0,netPosition:49});
    expect(result.salesCostBasisDifference).toBe(0);
    expect(result.receiptValuationDifference).toBe(0);
    expect(result.inventoryExclusionEffect).toBe(0);
    expect(result.otherBalanceSheetMovements).toBe(0);
  });
});
