import Decimal from "decimal.js";

const Money = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
const rounded = (value: Decimal.Value) => new Money(value).toDecimalPlaces(2).toNumber();
const difference = (a: number, b: number) => rounded(new Money(a).minus(b));

/** Source observations, not new balance-sheet entries. */
export interface ErpNetPositionReconciliation {
  periodicInventory: boolean;
  salesRevenue: number;
  salesCost: number;
  stockMixingAdjustment: number;
  postedMixingAdjustment: number;
  mixingVoucherCount: number;
  legacyMixingLineCount: number;
  missingMixingDocumentCount: number;
  /** Current operational linkage is not a historical snapshot. */
  offloadedUnpostedPurchaseCount: number | null;
  /** Signed effect of a separately reviewed legacy supplier opening, not a booked expense. */
  unpostedSupplierOpeningDifference?: number | null;
  inventoryCostBasisDifference?: number | null;
  inventoryQuantityMismatchCount?: number | null;
}

export function calculateErpOperatingBridge(
  sources: ErpNetPositionReconciliation,
  report: { incomeTotal: number; expensesTotal: number; netPosition: number }
) {
  const costProfit = new Money(sources.salesRevenue).minus(sources.salesCost);
  const operatingResult = costProfit.minus(report.expensesTotal);
  // This includes non-sales income, return margins and any difference between
  // the posted Sales Revenue account and the recorded sale-line revenue.
  const otherIncome = new Money(report.incomeTotal).minus(sources.salesRevenue);
  const explained = operatingResult.plus(sources.stockMixingAdjustment).plus(otherIncome)
    .plus(sources.inventoryCostBasisDifference ?? 0)
    .plus(sources.unpostedSupplierOpeningDifference ?? 0);
  return {
    costProfit: rounded(costProfit),
    operatingResult: rounded(operatingResult),
    otherIncome: rounded(otherIncome),
    otherBalanceSheetMovements: rounded(new Money(report.netPosition).minus(explained)),
    mixingPostingDifference: difference(sources.stockMixingAdjustment, sources.postedMixingAdjustment),
  };
}

/** A custom range is closing minus opening, not a fresh all-time mixing total. */
export function differenceErpReconciliation(
  closing: ErpNetPositionReconciliation | null | undefined,
  opening: ErpNetPositionReconciliation | null | undefined
): ErpNetPositionReconciliation | undefined {
  if (!closing || !opening) return undefined;
  return {
    periodicInventory: closing.periodicInventory && opening.periodicInventory,
    salesRevenue: difference(closing.salesRevenue, opening.salesRevenue),
    salesCost: difference(closing.salesCost, opening.salesCost),
    stockMixingAdjustment: difference(closing.stockMixingAdjustment, opening.stockMixingAdjustment),
    postedMixingAdjustment: difference(closing.postedMixingAdjustment, opening.postedMixingAdjustment),
    mixingVoucherCount: closing.mixingVoucherCount - opening.mixingVoucherCount,
    legacyMixingLineCount: closing.legacyMixingLineCount - opening.legacyMixingLineCount,
    missingMixingDocumentCount: closing.missingMixingDocumentCount - opening.missingMixingDocumentCount,
    offloadedUnpostedPurchaseCount: null,
    unpostedSupplierOpeningDifference: null,
    inventoryCostBasisDifference: null,
    inventoryQuantityMismatchCount: null,
  };
}
