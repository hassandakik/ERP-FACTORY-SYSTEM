import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { DailySummary, GroupingType } from "@/pages/salesreportlegacy/types";

type SalesGroupField = "date" | "type" | "items" | "qty" | "sales";
const num = (value: number) => (Number.isFinite(value) ? String(value) : null);

/*
 * /sales-report shows the server summary from /api/sales-report/summary (single
 * company) or /api/dashboard/sales-report-all/summary (All Companies). Both
 * return every period group for the report's filters, with no paging; rules
 * run on those groups. Cost Price, Cost Profit and the configured price/profit
 * columns are cost-role values and are not facets. Total Sales is a facet only
 * for a single company, where every group shares its currency. The Total row,
 * KPIs and exports keep the report's own scope.
 */
export function salesReportGroupColumns(grouping: GroupingType, multiCompany: boolean) {
  const fields: readonly SalesGroupField[] = multiCompany
    ? ["date", "type", "items", "qty"]
    : ["date", "type", "items", "qty", "sales"];
  return defineLoadedTableColumns<DailySummary, SalesGroupField>(
    fields,
    { date: "Date", type: "Type", items: "Items", qty: "Qty", sales: "Total Sales" },
    { date: grouping === "daily" ? "date" : "text", type: "text", items: "number", qty: "number", sales: "number" },
    {
      date: (row) => row.dateKey || null,
      type: (row) => (row.hasMixedSales ? "Credit + Cash" : row.isCreditSale ? "Credit" : "Cash"),
      items: (row) => num(row.itemCount),
      qty: (row) => num(row.totalQty),
      sales: (row) => num(row.totalSales),
    }
  );
}
