import { type DataTableColumn } from "@/components/ui/data-table";
import { useStockInSalesReportComparisonState } from "./useStockInSalesReportComparisonState";
import { stockInSalesReportText } from "@/i18n/catalog/stock-in-sales-report";

export function comparisonItemColumn(): DataTableColumn<
  ReturnType<typeof useStockInSalesReportComparisonState>["itemRules"]["filteredRows"][number]
> {
  return {
    id: "item",
    header: stockInSalesReportText("stock-in-sales-report.item"),
    cell: (row) => (
      <>
        <div className="font-medium">{row.stockItemName}</div>
        <div className="text-xs text-muted-foreground">{row.stockItemCode}</div>
      </>
    ),
  };
}
