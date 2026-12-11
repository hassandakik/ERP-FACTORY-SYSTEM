import { describe, expect, it } from "vitest";
import {
  calculateErpOperatingBridge,
  differenceErpReconciliation,
  type ErpNetPositionReconciliation,
} from "../shared/erpNetPositionReconciliation";

const jnah: ErpNetPositionReconciliation = {
  periodicInventory: true,
  salesRevenue: 115079,
  salesCost: 97811.94,
  stockMixingAdjustment: -488.65,
  postedMixingAdjustment: -488.66,
  mixingVoucherCount: 3,
  legacyMixingLineCount: 2,
  missingMixingDocumentCount: 0,
  offloadedUnpostedPurchaseCount: 1,
};
const jnahReport = { incomeTotal: 115081.01, expensesTotal: 25796.51, netPosition: -10166.44 };

describe("ERP Net Position operating reconciliation", () => {
  it("explains the live Jnah amounts without subtracting stock mixing twice", () => {
    const before = { ...jnahReport };
    const result = calculateErpOperatingBridge(jnah, jnahReport);
    expect(result).toEqual({
      costProfit: 17267.06,
      operatingResult: -8529.45,
      capitalizedReceiptCharges: 0,
      salesCostBasisDifference: 0,
      receiptValuationDifference: 0,
      inventoryExclusionEffect: 0,
      containerCostCorrectionEffect: 0,
      advanceDeductionEffect: 0,
      otherIncome: 2.01,
      otherBalanceSheetMovements: -1150.35,
      mixingPostingDifference: 0.01,
    });
    expect(jnahReport).toEqual(before);
    expect(
      Math.round(
        (result.operatingResult + jnah.stockMixingAdjustment + result.otherIncome + result.otherBalanceSheetMovements) *
          100
      ) / 100
    ).toBe(jnahReport.netPosition);
  });

  it("supports gains, consumption, edits, and cancellations without a hard-coded adjustment", () => {
    const revised = { ...jnah, stockMixingAdjustment: 155, postedMixingAdjustment: 155, mixingVoucherCount: 1 };
    const result = calculateErpOperatingBridge(revised, { ...jnahReport, netPosition: -9522.79 });
    expect(result.mixingPostingDifference).toBe(0);
    expect(result.otherBalanceSheetMovements).toBe(-1150.35);
    expect(
      calculateErpOperatingBridge(
        { ...revised, stockMixingAdjustment: 0, postedMixingAdjustment: 0 },
        { ...jnahReport, netPosition: -9677.79 }
      ).otherBalanceSheetMovements
    ).toBe(-1150.35);
  });

  it("reconciles the source-backed settlement expense and inventory valuation without changing Net Position", () => {
    const result = calculateErpOperatingBridge(
      {
        ...jnah,
        offloadedUnpostedPurchaseCount: 0,
        inventoryCostBasisDifference: -17.85,
        inventoryQuantityMismatchCount: 0,
      },
      { ...jnahReport, expensesTotal: 26929.01 }
    );
    expect(result.operatingResult).toBe(-9661.95);
    expect(result.otherBalanceSheetMovements).toBe(0);
  });

  it("identifies the audited pending opening difference without treating it as a posted expense", () => {
    const pending = {
      ...jnah,
      inventoryCostBasisDifference: -17.85,
      unpostedSupplierOpeningDifference: -1132.5,
    };
    const before = calculateErpOperatingBridge(pending, jnahReport);
    expect(before.operatingResult).toBe(-8529.45);
    expect(before.otherBalanceSheetMovements).toBe(0);
    const posted = calculateErpOperatingBridge(
      { ...pending, unpostedSupplierOpeningDifference: null, offloadedUnpostedPurchaseCount: 0 },
      { ...jnahReport, expensesTotal: 26929.01 }
    );
    expect(posted.otherBalanceSheetMovements).toBe(0);
    expect(
      calculateErpOperatingBridge(pending, { ...jnahReport, netPosition: -10116.44 }).otherBalanceSheetMovements
    ).toBe(50);
    expect(
      calculateErpOperatingBridge({ ...pending, unpostedSupplierOpeningDifference: null }, jnahReport)
        .otherBalanceSheetMovements
    ).toBe(-1132.5);
  });

  it("takes the difference between dated snapshots and does not repeat cumulative mixing", () => {
    const earlier = {
      ...jnah,
      salesRevenue: 100000,
      salesCost: 85000,
      stockMixingAdjustment: 155,
      postedMixingAdjustment: 155,
      mixingVoucherCount: 1,
      offloadedUnpostedPurchaseCount: 1,
    };
    const period = differenceErpReconciliation(jnah, earlier);
    expect(period).toMatchObject({
      salesRevenue: 15079,
      salesCost: 12811.94,
      stockMixingAdjustment: -643.65,
      postedMixingAdjustment: -643.66,
      mixingVoucherCount: 2,
      offloadedUnpostedPurchaseCount: null,
    });
    expect(differenceErpReconciliation(jnah, undefined)).toBeUndefined();
    expect(differenceErpReconciliation({ ...jnah, periodicInventory: false }, earlier)?.periodicInventory).toBe(false);
  });
});
