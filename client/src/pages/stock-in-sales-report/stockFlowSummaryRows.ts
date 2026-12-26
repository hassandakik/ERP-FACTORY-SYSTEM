// Extracted from ./StockInSalesReportDetailModel.ts
import type { UsdReportProjection } from "@/lib/usdReportProjection";
import { type DetailResponse } from "./StockInSalesReportDetailModelHelpers";
import { stockInSalesReportText } from "@/i18n/catalog/stock-in-sales-report";

export function stockFlowSummaryRows(
  summary: DetailResponse["summary"],
  periodLabel: string,
  projection: UsdReportProjection
): Array<{ metric: string; value: string | number }> {
  const moneyRow = (metric: string, value: number) => ({ metric, value: projection.amount(value) ?? "" });
  return [
    { metric: stockInSalesReportText("stock-in-sales-report.period"), value: periodLabel },
    { metric: stockInSalesReportText("stock-in-sales-report.openingStockQty"), value: summary.openingStockQty },
    moneyRow(stockInSalesReportText("stock-in-sales-report.openingStockValue"), summary.openingStockValue),
    { metric: stockInSalesReportText("stock-in-sales-report.stockInQty"), value: summary.stockInQty },
    moneyRow(stockInSalesReportText("stock-in-sales-report.stockInValue"), summary.stockInValue),
    {
      metric: stockInSalesReportText("stock-in-sales-report.stockAdjustmentsNetQty"),
      value: summary.stockAdjustmentQty,
    },
    { metric: stockInSalesReportText("stock-in-sales-report.totalAvailableQty"), value: summary.totalAvailableQty },
    { metric: stockInSalesReportText("stock-in-sales-report.stockOutQty"), value: summary.stockOutQty },
    { metric: stockInSalesReportText("stock-in-sales-report.closingStockQty"), value: summary.closingStockQty },
    moneyRow(stockInSalesReportText("stock-in-sales-report.closingStockValue"), summary.closingStockValue),
    moneyRow(stockInSalesReportText("stock-in-sales-report.totalSales"), summary.totalSales),
    moneyRow(stockInSalesReportText("stock-in-sales-report.costOfSales"), summary.costOfSales),
    moneyRow(stockInSalesReportText("stock-in-sales-report.grossProfit"), summary.costProfit),
    moneyRow(stockInSalesReportText("stock-in-sales-report.averageProfitBale"), summary.avgProfitPerBale),
  ];
}
