import type { InventoryRecord } from "./OpeningStockDetailHelpers";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { withReportHeaderMenus, type useStockReportColumnMenus } from "../stock-ledger/stockReportColumnMenus";
import { formatDateTime, formatFixed } from "@/lib/format";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockSummaryCatalog, stockSummaryText, StockSummaryMessage } from "@/i18n/catalog/stock-summary";

const ID_TO_AVG_RATE_COLUMNS: DataTableColumn<InventoryRecord>[] = [
  { id: "id", header: "ID", className: "font-mono", cell: (rec) => rec.id },
  {
    id: "location",
    get header() {
      return stockSummaryText("stock-summary.location");
    },
    cell: (rec) => rec.locationName,
  },
  {
    id: "status",
    get header() {
      return stockSummaryText("stock-summary.status");
    },
    cell: (rec) =>
      rec.locationStatus === "Active" ? (
        <span className="text-success-soft-foreground">
          <StockSummaryMessage k="stock-summary.active" />
        </span>
      ) : rec.locationStatus === "INACTIVE" ? (
        <span className="text-warning-soft-foreground font-semibold">
          <StockSummaryMessage k="stock-summary.inactive" />
        </span>
      ) : (
        <span className="text-destructive font-semibold">
          <StockSummaryMessage k="stock-summary.deleted" />
        </span>
      ),
  },
  {
    id: "quantity",
    get header() {
      return stockSummaryText("stock-summary.quantity");
    },
    numeric: true,
    className: "font-mono",
    cell: (rec) => formatFixed(rec.quantity, 0),
  },
  {
    id: "avgRate",
    get header() {
      return stockSummaryText("stock-summary.avgRate");
    },
    numeric: true,
    className: "font-mono",
    cell: (rec) => formatFixed(rec.averageRate),
  },
];

const LAST_UPDATED_COLUMN: DataTableColumn<InventoryRecord> = {
  id: "lastUpdated",
  get header() {
    return stockSummaryText("stock-summary.lastUpdated");
  },
  className: "text-sm text-muted-foreground",
  cell: (rec) => formatDateTime(rec.lastUpdated),
};

export function InventoryRecordsTable({
  menus,
  formatAmount,
}: {
  menus: ReturnType<typeof useStockReportColumnMenus<InventoryRecord>>;
  formatAmount: (amount: number) => string;
}) {
  const { t } = useModuleTranslation(stockSummaryCatalog);
  return (
    <>
      {menus.filteredRows.length > 0 ? (
        <DataTable
          columns={withReportHeaderMenus<InventoryRecord>(
            [
              ...ID_TO_AVG_RATE_COLUMNS,
              {
                id: "totalValue",
                header: t("stock-summary.totalValue"),
                numeric: true,
                className: "font-mono",
                cell: (rec) => formatAmount(rec.totalValue),
              },
              LAST_UPDATED_COLUMN,
            ],
            menus,
            { avgRate: "rate", totalValue: "value", lastUpdated: "updated" }
          )}
          rows={menus.filteredRows}
          rowKey={(rec) => rec.id}
          rowProps={(rec) => ({ className: rec.locationDeleted ? "opacity-50 line-through" : "" })}
        />
      ) : (
        <p className="text-muted-foreground text-center py-4">
          {menus.active ? t("stock-summary.noMatchingInventoryRecords") : t("stock-summary.noInventoryRecordsFound")}
        </p>
      )}
    </>
  );
}
