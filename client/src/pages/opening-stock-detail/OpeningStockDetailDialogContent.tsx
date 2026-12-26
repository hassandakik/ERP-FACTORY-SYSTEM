import type { InventoryRecord } from "@/pages/opening-stock-detail/OpeningStockDetailHelpers";
import type { DataTableColumn } from "@/components/ui/data-table";
import {
  StockReportColumnControls,
  useStockReportColumnMenus,
  type StockReportColumn,
} from "../stock-ledger/stockReportColumnMenus";
import type { DebugData } from "./OpeningStockDetailHelpers";
// Extracted from ./OpeningStockDetail.tsx
import { Skeleton } from "@/components/ui/skeleton";
import { DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DataTable } from "@/components/ui/data-table";

import { useOpeningStockDetailState } from "./useOpeningStockDetailState";
import { formatDateTime, formatFixed } from "@/lib/format";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockSummaryCatalog, stockSummaryText, StockSummaryMessage } from "@/i18n/catalog/stock-summary";

const INVENTORY_COLUMNS: StockReportColumn<DebugData["inventoryRecords"][number]>[] = [
  { id: "id", label: "ID", kind: "number", value: (r) => r.id },
  {
    id: "location",
    get label() {
      return stockSummaryText("stock-summary.location");
    },
    kind: "text",
    value: (r) => r.locationName,
  },
  {
    id: "status",
    get label() {
      return stockSummaryText("stock-summary.status");
    },
    kind: "text",
    value: (r) =>
      r.locationStatus === "Active"
        ? stockSummaryText("stock-summary.active")
        : r.locationStatus === "INACTIVE"
          ? "INACTIVE"
          : "DELETED",
  },
  {
    id: "quantity",
    get label() {
      return stockSummaryText("stock-summary.quantity");
    },
    kind: "number",
    value: (r) => r.quantity,
  },
  {
    id: "rate",
    get label() {
      return stockSummaryText("stock-summary.avgRate");
    },
    kind: "number",
    value: (r) => r.averageRate,
  },
  {
    id: "value",
    get label() {
      return stockSummaryText("stock-summary.totalValue");
    },
    kind: "number",
    value: (r) => r.totalValue,
  },
  {
    id: "updated",
    get label() {
      return stockSummaryText("stock-summary.lastUpdated");
    },
    kind: "text",
    value: (r) => formatDateTime(r.lastUpdated),
  },
];

function StockItemMasterData({ stockItem }: { stockItem: DebugData["stockItem"] }) {
  const { t, tNode } = useModuleTranslation(stockSummaryCatalog);
  return (
    <div className="bg-muted/50 p-4 rounded-lg">
      <h3 className="font-semibold mb-2">{t("stock-summary.stockItemMasterData")}</h3>
      <div className="grid grid-cols-2 gap-2 text-sm">
        <div>{tNode("stock-summary.code2", { code: <span className="font-mono">{stockItem.code}</span> })}</div>
        <div>{tNode("stock-summary.name", { name: stockItem.name })}</div>
        <div>
          {tNode("stock-summary.openingQty2", {
            openingQty: <span className="font-mono">{stockItem.openingQty}</span>,
          })}
        </div>
        <div>
          {tNode("stock-summary.openingRate3", {
            openingRate: <span className="font-mono">{stockItem.openingRate}</span>,
          })}
        </div>
        <div>
          {tNode("stock-summary.openingValue3", {
            openingValue: <span className="font-mono">{stockItem.openingValue}</span>,
          })}
        </div>
      </div>
    </div>
  );
}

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

export function OpeningStockDetailDialogContent({
  debugData,
  debugLoading,
  formatAmount,
  selectedItem,
}: Pick<
  ReturnType<typeof useOpeningStockDetailState>,
  "debugData" | "debugLoading" | "formatAmount" | "selectedItem"
>) {
  const { t, tNode } = useModuleTranslation(stockSummaryCatalog);
  const menus = useStockReportColumnMenus(
    debugData?.inventoryRecords ?? [],
    INVENTORY_COLUMNS,
    String(debugData?.stockItem.id ?? selectedItem?.id),
    "opening-debug"
  );
  return (
    <DialogContent className="max-w-3xl max-h-[80vh] overflow-auto">
      <DialogHeader>
        <DialogTitle>
          {tNode("stock-summary.inventoryDetails", { name: selectedItem?.name || t("stock-summary.loading") })}
        </DialogTitle>
      </DialogHeader>

      {debugLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : debugData ? (
        <div className="space-y-4">
          <StockItemMasterData stockItem={debugData.stockItem} />

          {/* Inventory Records */}
          <div>
            <h3 className="font-semibold mb-2">
              {tNode("stock-summary.inventoryRecordsActiveTotal", {
                activeRecordCount: debugData.totals.activeRecordCount,
                recordCount: debugData.totals.recordCount,
              })}
            </h3>
            <StockReportColumnControls menus={menus} allSurfaces />
            {menus.filteredRows.length > 0 ? (
              <DataTable
                columns={[
                  ...ID_TO_AVG_RATE_COLUMNS,
                  {
                    id: "totalValue",
                    header: t("stock-summary.totalValue"),
                    numeric: true,
                    className: "font-mono",
                    cell: (rec) => formatAmount(rec.totalValue),
                  },
                  LAST_UPDATED_COLUMN,
                ]}
                rows={menus.filteredRows}
                rowKey={(rec) => rec.id}
                rowProps={(rec) => ({ className: rec.locationDeleted ? "opacity-50 line-through" : "" })}
              />
            ) : (
              <p className="text-muted-foreground text-center py-4">
                {menus.active
                  ? t("stock-summary.noMatchingInventoryRecords")
                  : t("stock-summary.noInventoryRecordsFound")}
              </p>
            )}
          </div>

          {/* Active Totals (what shows in closing balance) */}
          <div className="bg-success-soft p-4 rounded-lg border border-success-soft-border">
            <h3 className="font-semibold mb-2 text-success-soft-foreground">
              {t("stock-summary.activeLocationsOnlyClosing")}
            </h3>
            <div className="grid grid-cols-3 [&>*]:min-w-0 [&>*]:wrap-anywhere gap-4 text-center">
              <div>
                <div className="text-2xl font-bold font-mono text-success-soft-foreground">
                  {formatFixed(debugData.totals.activeQuantity)}
                </div>
                <div className="text-sm text-muted-foreground">{t("stock-summary.quantity")}</div>
              </div>
              <div>
                <div className="text-2xl font-bold font-mono text-success-soft-foreground">
                  {debugData.totals.activeQuantity > 0
                    ? formatFixed(debugData.totals.activeValue / debugData.totals.activeQuantity)
                    : "0.00"}
                </div>
                <div className="text-sm text-muted-foreground">{t("stock-summary.avgRate")}</div>
              </div>
              <div>
                <div className="text-2xl font-bold font-mono text-success-soft-foreground">
                  {formatAmount(debugData.totals.activeValue)}
                </div>
                <div className="text-sm text-muted-foreground">{t("stock-summary.value")}</div>
              </div>
            </div>
          </div>

          {/* All Records Totals (for reference) */}
          {debugData.totals.recordCount > debugData.totals.activeRecordCount && (
            <div className="bg-muted/30 p-4 rounded-lg border border-muted">
              <h3 className="font-semibold mb-2 text-muted-foreground">
                {t("stock-summary.allRecordsIncludingDeleted")}
              </h3>
              <div className="grid grid-cols-3 [&>*]:min-w-0 [&>*]:wrap-anywhere gap-4 text-center text-muted-foreground">
                <div>
                  <div className="text-xl font-mono">{formatFixed(debugData.totals.totalQuantity)}</div>
                  <div className="text-sm">{t("stock-summary.quantity")}</div>
                </div>
                <div>
                  <div className="text-xl font-mono">{formatFixed(debugData.totals.calculatedRate)}</div>
                  <div className="text-sm">{t("stock-summary.avgRate")}</div>
                </div>
                <div>
                  <div className="text-xl font-mono">{formatAmount(debugData.totals.totalValue)}</div>
                  <div className="text-sm">{t("stock-summary.value")}</div>
                </div>
              </div>
            </div>
          )}

          <p className="text-xs text-muted-foreground">{t("stock-summary.theClosingBalanceNow")}</p>
        </div>
      ) : (
        <p className="text-muted-foreground text-center py-8">{t("stock-summary.unableToLoadInventory")}</p>
      )}
    </DialogContent>
  );
}
