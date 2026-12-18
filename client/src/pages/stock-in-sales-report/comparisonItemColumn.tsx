import { type DataTableColumn } from "@/components/ui/data-table";
import { useStockInSalesReportComparisonState } from "./useStockInSalesReportComparisonState";

export function comparisonItemColumn(): DataTableColumn<
  ReturnType<typeof useStockInSalesReportComparisonState>["pagedItemRows"][number]
> {
  return {
    id: "item",
    header: "Item",
    cell: (row) => (
      <>
        <div className="font-medium">{row.stockItemName}</div>
        <div className="text-xs text-muted-foreground">{row.stockItemCode}</div>
      </>
    ),
  };
}
