import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { ReportGrouping, StockInSalesRow } from "./StockInSalesReportSummaryModelModel";
import type { GroupedSalesRow, GroupedStockInRow } from "./StockInSalesReportDetailModelHelpers";

const num = (value: number) => (Number.isFinite(value) ? String(value) : null);

/*
 * /stock-in-sales-report reads /api/reports/stock-in-sales, which returns every
 * period row for the report's period, location, group and search filters
 * (rowCount equals the rows returned). Rules run on those periods. Stock Value,
 * Sales and Gross Profit are cost or profit values and are not facets. The
 * Total row, the summary pills and the Excel, CSV and print outputs keep the
 * report's server scope.
 */
export function stockInSalesPeriodColumns(grouping: ReportGrouping, periodLabel: string) {
  return defineLoadedTableColumns(
    ["period", "opening", "stockIn", "stockOut", "inHand"] as const,
    { period: periodLabel, opening: "Opening", stockIn: "Stock In", stockOut: "Stock Out", inHand: "Stock in Hand" },
    {
      period: grouping === "daily" ? "date" : "text",
      opening: "number",
      stockIn: "number",
      stockOut: "number",
      inHand: "number",
    },
    {
      period: (row: StockInSalesRow) => row.periodKey || null,
      opening: (row: StockInSalesRow) => num(row.openingStockQty),
      stockIn: (row: StockInSalesRow) => num(row.stockInQty),
      stockOut: (row: StockInSalesRow) => num(row.stockOutQty),
      inHand: (row: StockInSalesRow) => num(row.closingStockQty),
    }
  );
}

/*
 * The detail view (?view=detail) reads /api/reports/stock-in-sales/detail with
 * exportAll, so each section is complete unless the server marks it truncated
 * at its 20,000-line safety limit. A truncated section gets no rules. Grouped
 * rows merge several dates, containers or locations, so only single-valued
 * fields are facets; rates, values and profits are not. Section footers keep
 * the whole section.
 */
export const stockInDetailColumns = defineLoadedTableColumns(
  ["item", "qty"] as const,
  { item: "Item", qty: "Qty" },
  { item: "text", qty: "number" },
  {
    item: (row: GroupedStockInRow) => row.stockItemName.trim() || null,
    qty: (row: GroupedStockInRow) => num(row.quantity),
  }
);
export const salesDetailColumns = defineLoadedTableColumns(
  ["date", "item", "qty"] as const,
  { date: "Date", item: "Item", qty: "Qty" },
  { date: "date", item: "text", qty: "number" },
  {
    date: (row: GroupedSalesRow) =>
      /^\d{4}-\d{2}-\d{2}/.test(row.activityDate) ? row.activityDate.slice(0, 10) : null,
    item: (row: GroupedSalesRow) => row.stockItemName.trim() || null,
    qty: (row: GroupedSalesRow) => num(row.quantity),
  }
);
