import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { DailySummary, GroupingType } from "@/pages/salesreportlegacy/types";
import { salesReportText } from "@/i18n/catalog/sales-report";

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
    {
      date: salesReportText("sales-report.date"),
      type: salesReportText("sales-report.type"),
      items: salesReportText("sales-report.items"),
      qty: salesReportText("sales-report.qty"),
      sales: salesReportText("sales-report.totalSales"),
    },
    { date: grouping === "daily" ? "date" : "text", type: "text", items: "number", qty: "number", sales: "number" },
    {
      date: (row) => row.dateKey || null,
      type: (row) =>
        row.hasMixedSales
          ? salesReportText("sales-report.creditCash")
          : row.isCreditSale
            ? salesReportText("sales-report.credit")
            : salesReportText("sales-report.cash"),
      items: (row) => num(row.itemCount),
      qty: (row) => num(row.totalQty),
      sales: (row) => num(row.totalSales),
    }
  );
}
