// Extracted from ./StockInSalesReportDetailModel.ts
import type { UsdReportProjection } from "@/lib/usdReportProjection";
import { type DetailResponse } from "./StockInSalesReportDetailModelHelpers";

export function stockFlowSummaryRows(
  summary: DetailResponse["summary"],
  periodLabel: string,
  projection: UsdReportProjection
): Array<{ metric: string; value: string | number }> {
  const moneyRow = (metric: string, value: number) => ({ metric, value: projection.amount(value) ?? "" });
  return [
    { metric: "Period", value: periodLabel },
    { metric: "Opening Stock Qty", value: summary.openingStockQty },
    moneyRow("Opening Stock Value", summary.openingStockValue),
    { metric: "Stock In Qty", value: summary.stockInQty },
    moneyRow("Stock In Value", summary.stockInValue),
    { metric: "Stock Adjustments Net Qty", value: summary.stockAdjustmentQty },
    { metric: "Total Available Qty", value: summary.totalAvailableQty },
    { metric: "Stock Out Qty", value: summary.stockOutQty },
    { metric: "Closing Stock Qty", value: summary.closingStockQty },
    moneyRow("Closing Stock Value", summary.closingStockValue),
    moneyRow("Total Sales", summary.totalSales),
    moneyRow("Cost of Sales", summary.costOfSales),
    moneyRow("Gross Profit", summary.costProfit),
    moneyRow("Average Profit / Bale", summary.avgProfitPerBale),
  ];
}
