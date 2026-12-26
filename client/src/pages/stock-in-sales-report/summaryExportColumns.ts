import { stockInSalesReportText } from "@/i18n/catalog/stock-in-sales-report";
import type { OperationalExcelSheet } from "@/lib/operationalExcelExport";

/** Columns of the period summary workbook, titled in the user's language. */
export const summaryExportColumns = (periodColumnLabel: string): OperationalExcelSheet["columns"] => [
  { key: "period", header: periodColumnLabel, width: 22 },
  {
    key: "openingStockQty",
    header: stockInSalesReportText("stock-in-sales-report.openingQty"),
    type: "decimal",
    width: 16,
  },
  {
    key: "stockInQty",
    header: stockInSalesReportText("stock-in-sales-report.stockIn"),
    type: "decimal",
    width: 16,
  },
  {
    key: "stockOutQty",
    header: stockInSalesReportText("stock-in-sales-report.stockOut"),
    type: "decimal",
    width: 16,
  },
  {
    key: "closingStockQty",
    header: stockInSalesReportText("stock-in-sales-report.closingQty"),
    type: "decimal",
    width: 16,
  },
  {
    key: "closingStockValue",
    header: stockInSalesReportText("stock-in-sales-report.closingValue"),
    type: "money",
    width: 18,
  },
  {
    key: "totalSales",
    header: stockInSalesReportText("stock-in-sales-report.sales"),
    type: "money",
    width: 18,
  },
  {
    key: "costProfit",
    header: stockInSalesReportText("stock-in-sales-report.grossProfit"),
    type: "money",
    width: 18,
  },
];
