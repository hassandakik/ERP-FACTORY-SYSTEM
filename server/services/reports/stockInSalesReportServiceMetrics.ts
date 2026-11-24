// Extracted from ./stockInSalesReportService.ts
import {
  ZERO,
  decimal,
  divideOrZero,
  emptyMetrics,
  toNumber,
  type InventoryBalance,
  type MutableMetrics,
  type StockInSalesReportFilters,
  type StockInSalesReportMetrics,
  type StockInSalesReportRow,
} from "./stockInSalesReportServiceGetAdjustmentRows";

export function toMetrics(metrics: MutableMetrics, opening: InventoryBalance): StockInSalesReportMetrics {
  // Positive stock adjustments are part of Stock In and consumption adjustments
  // are part of Stock Out. stockAdjustment* remains a net informational measure,
  // so it must not be added again here.
  const totalAvailableQty = opening.quantity.plus(metrics.stockInQty);
  const closingStockQty = totalAvailableQty.minus(metrics.stockOutQty);
  const closingStockValue = opening.value.plus(metrics.stockInValue).minus(metrics.stockOutValue);
  return {
    openingStockQty: toNumber(opening.quantity, 3),
    openingStockValue: toNumber(opening.value, 2),
    stockInQty: toNumber(metrics.stockInQty, 3),
    stockInValue: toNumber(metrics.stockInValue, 2),
    stockInAvgRate: toNumber(divideOrZero(metrics.stockInValue, metrics.stockInQty), 6),
    stockAdjustmentQty: toNumber(metrics.stockAdjustmentQty, 3),
    stockAdjustmentValue: toNumber(metrics.stockAdjustmentValue, 2),
    totalAvailableQty: toNumber(totalAvailableQty, 3),
    stockOutQty: toNumber(metrics.stockOutQty, 3),
    stockOutValue: toNumber(metrics.stockOutValue, 2),
    closingStockQty: toNumber(closingStockQty, 3),
    closingStockValue: toNumber(closingStockValue, 2),
    totalSales: toNumber(metrics.totalSales, 2),
    costOfSales: toNumber(metrics.costOfSales, 2),
    costProfit: toNumber(metrics.costProfit, 2),
    avgProfitPerBale: toNumber(divideOrZero(metrics.costProfit, metrics.stockOutQty), 6),
  };
}

export function mutableFromPublicMetrics(metrics: StockInSalesReportMetrics): MutableMetrics {
  return {
    stockInQty: decimal(metrics.stockInQty),
    stockInValue: decimal(metrics.stockInValue),
    stockAdjustmentQty: decimal(metrics.stockAdjustmentQty),
    stockAdjustmentValue: decimal(metrics.stockAdjustmentValue),
    stockOutQty: decimal(metrics.stockOutQty),
    stockOutValue: decimal(metrics.stockOutValue),
    totalSales: decimal(metrics.totalSales),
    costOfSales: decimal(metrics.costOfSales),
    costProfit: decimal(metrics.costProfit),
  };
}

/** The filters echoed back in the report. */
export function reportFilters(filters: StockInSalesReportFilters) {
  return {
    startDate: filters.startDate,
    endDate: filters.endDate,
    grouping: filters.grouping,
    profitFilter: filters.profitFilter,
    locationIds: filters.locationIds,
    stockGroupIds: filters.stockGroupIds,
    search: filters.search,
  };
}

/** The report summary over the rows that pass the profit filter. */
export function summarizeStockInSalesRows(
  filteredChronologicalRows: StockInSalesReportRow[]
): StockInSalesReportMetrics {
  let summary: StockInSalesReportMetrics;
  if (filteredChronologicalRows.length === 0) {
    summary = toMetrics(emptyMetrics(), { quantity: ZERO, value: ZERO });
  } else {
    const first = filteredChronologicalRows[0];
    const last = filteredChronologicalRows[filteredChronologicalRows.length - 1];
    const summaryAccumulator = filteredChronologicalRows.reduce<MutableMetrics>((total, row) => {
      const mutable = mutableFromPublicMetrics(row);
      total.stockInQty = total.stockInQty.plus(mutable.stockInQty);
      total.stockInValue = total.stockInValue.plus(mutable.stockInValue);
      total.stockAdjustmentQty = total.stockAdjustmentQty.plus(mutable.stockAdjustmentQty);
      total.stockAdjustmentValue = total.stockAdjustmentValue.plus(mutable.stockAdjustmentValue);
      total.stockOutQty = total.stockOutQty.plus(mutable.stockOutQty);
      total.stockOutValue = total.stockOutValue.plus(mutable.stockOutValue);
      total.totalSales = total.totalSales.plus(mutable.totalSales);
      total.costOfSales = total.costOfSales.plus(mutable.costOfSales);
      total.costProfit = total.costProfit.plus(mutable.costProfit);
      return total;
    }, emptyMetrics());
    summary = toMetrics(summaryAccumulator, {
      quantity: decimal(first.openingStockQty),
      value: decimal(first.openingStockValue),
    });
    summary.closingStockQty = last.closingStockQty;
    summary.closingStockValue = last.closingStockValue;
  }
  return summary;
}
