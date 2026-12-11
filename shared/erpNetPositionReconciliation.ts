import Decimal from "decimal.js";

const Money = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
const rounded = (value: Decimal.Value) => {
  const roundedValue = new Money(value).toDecimalPlaces(2).toNumber();
  return roundedValue === 0 ? 0 : roundedValue;
};
const difference = (a: number, b: number) => rounded(new Money(a).minus(b));

/** Source observations, not new balance-sheet entries. */
export interface ErpNetPositionReconciliation {
  periodicInventory: boolean;
  salesRevenue: number;
  salesCost: number;
  /** Exact persisted inventory relief for the same posted sales. */
  salesInventoryCost?: number;
  /** Posted import expenses already capitalized into linked receipts. */
  capitalizedReceiptCharges?: number;
  /** Dated landed-cost correction not already reflected in the operating formula. */
  containerCostCorrectionEffect?: number;
  /** Worker Advances asset consumed by payroll/manual deductions and dated
   * deduction corrections: salary cost settled without a cash expense line. */
  advanceDeductionEffect?: number;
  /** Actual itemized receipt value less the documented landed cost and local charges. */
  linkedReceiptValuationDifference?: number;
  /** Signed cost on zero-quantity or wrong-sign rows excluded from dated financial stock. */
  inventoryExcludedAnomalyValue?: number;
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
  const capitalizedReceiptCharges = new Money(sources.capitalizedReceiptCharges ?? 0);
  const operatingResult = costProfit.minus(report.expensesTotal).plus(capitalizedReceiptCharges);
  // A full cost-basis comparison already includes sale/receipt variances.
  // For dated periods that comparison is unavailable: use exact event values.
  const salesCostBasisDifference =
    sources.inventoryCostBasisDifference == null && sources.salesInventoryCost != null
      ? new Money(sources.salesCost).minus(sources.salesInventoryCost)
      : new Money(0);
  const receiptValuationDifference =
    sources.inventoryCostBasisDifference == null
      ? new Money(sources.linkedReceiptValuationDifference ?? 0)
      : new Money(0);
  const inventoryExclusionEffect =
    sources.inventoryCostBasisDifference == null
      ? new Money(sources.inventoryExcludedAnomalyValue ?? 0).negated()
      : new Money(0);
  // This includes non-sales income, return margins and any difference between
  // the posted Sales Revenue account and the recorded sale-line revenue.
  const otherIncome = new Money(report.incomeTotal).minus(sources.salesRevenue);
  const explained = operatingResult
    .plus(sources.containerCostCorrectionEffect ?? 0)
    .plus(sources.advanceDeductionEffect ?? 0)
    .plus(sources.stockMixingAdjustment)
    .plus(otherIncome)
    .plus(salesCostBasisDifference)
    .plus(receiptValuationDifference)
    .plus(inventoryExclusionEffect)
    .plus(sources.inventoryCostBasisDifference ?? 0)
    .plus(sources.unpostedSupplierOpeningDifference ?? 0);
  return {
    costProfit: rounded(costProfit),
    operatingResult: rounded(operatingResult),
    capitalizedReceiptCharges: rounded(capitalizedReceiptCharges),
    containerCostCorrectionEffect: rounded(sources.containerCostCorrectionEffect ?? 0),
    advanceDeductionEffect: rounded(sources.advanceDeductionEffect ?? 0),
    salesCostBasisDifference: rounded(salesCostBasisDifference),
    receiptValuationDifference: rounded(receiptValuationDifference),
    inventoryExclusionEffect: rounded(inventoryExclusionEffect),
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
    salesInventoryCost:
      closing.salesInventoryCost != null && opening.salesInventoryCost != null
        ? difference(closing.salesInventoryCost, opening.salesInventoryCost)
        : undefined,
    capitalizedReceiptCharges: difference(
      closing.capitalizedReceiptCharges ?? 0,
      opening.capitalizedReceiptCharges ?? 0
    ),
    containerCostCorrectionEffect: difference(
      closing.containerCostCorrectionEffect ?? 0,
      opening.containerCostCorrectionEffect ?? 0
    ),
    advanceDeductionEffect: difference(closing.advanceDeductionEffect ?? 0, opening.advanceDeductionEffect ?? 0),
    linkedReceiptValuationDifference: difference(
      closing.linkedReceiptValuationDifference ?? 0,
      opening.linkedReceiptValuationDifference ?? 0
    ),
    inventoryExcludedAnomalyValue:
      closing.inventoryExcludedAnomalyValue != null && opening.inventoryExcludedAnomalyValue != null
        ? difference(closing.inventoryExcludedAnomalyValue, opening.inventoryExcludedAnomalyValue)
        : undefined,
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
