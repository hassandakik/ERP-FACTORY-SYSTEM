import {
  StockReportColumnControls,
  useStockReportColumnMenus,
  type StockReportColumn,
} from "../stock-ledger/stockReportColumnMenus";
import type { DebugData } from "./OpeningStockDetailHelpers";
// Extracted from ./OpeningStockDetail.tsx
import { Skeleton } from "@/components/ui/skeleton";
import { DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatNumber } from "./OpeningStockDetailHelpers";
import { useOpeningStockDetailState } from "./useOpeningStockDetailState";
import { formatDateTime } from "@/lib/format";

const INVENTORY_COLUMNS: StockReportColumn<DebugData["inventoryRecords"][number]>[] = [
  { id: "id", label: "ID", kind: "number", value: (r) => r.id },
  { id: "location", label: "Location", kind: "text", value: (r) => r.locationName },
  {
    id: "status",
    label: "Status",
    kind: "text",
    value: (r) => (r.locationStatus === "Active" ? "Active" : r.locationStatus === "INACTIVE" ? "INACTIVE" : "DELETED"),
  },
  { id: "quantity", label: "Quantity", kind: "number", value: (r) => r.quantity },
  { id: "rate", label: "Avg Rate", kind: "number", value: (r) => r.averageRate },
  { id: "value", label: "Total Value", kind: "number", value: (r) => r.totalValue },
  { id: "updated", label: "Last Updated", kind: "text", value: (r) => formatDateTime(r.lastUpdated) },
];

export function OpeningStockDetailDialogContent({
  debugData,
  debugLoading,
  formatAmount,
  selectedItem,
}: Pick<
  ReturnType<typeof useOpeningStockDetailState>,
  "debugData" | "debugLoading" | "formatAmount" | "selectedItem"
>) {
  const menus = useStockReportColumnMenus(
    debugData?.inventoryRecords ?? [],
    INVENTORY_COLUMNS,
    String(debugData?.stockItem.id ?? selectedItem?.id),
    "opening-debug"
  );
  return (
    <DialogContent className="max-w-3xl max-h-[80vh] overflow-auto">
      <DialogHeader>
        <DialogTitle>Inventory Details: {selectedItem?.name || "Loading..."}</DialogTitle>
      </DialogHeader>

      {debugLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : debugData ? (
        <div className="space-y-4">
          {/* Stock Item Info */}
          <div className="bg-muted/50 p-4 rounded-lg">
            <h3 className="font-semibold mb-2">Stock Item Master Data</h3>
            <div className="grid grid-cols-2 gap-2 text-sm">
              <div>
                Code: <span className="font-mono">{debugData.stockItem.code}</span>
              </div>
              <div>Name: {debugData.stockItem.name}</div>
              <div>
                Opening Qty: <span className="font-mono">{debugData.stockItem.openingQty}</span>
              </div>
              <div>
                Opening Rate: <span className="font-mono">{debugData.stockItem.openingRate}</span>
              </div>
              <div>
                Opening Value: <span className="font-mono">{debugData.stockItem.openingValue}</span>
              </div>
            </div>
          </div>

          {/* Inventory Records */}
          <div>
            <h3 className="font-semibold mb-2">
              Inventory Records ({debugData.totals.activeRecordCount} active / {debugData.totals.recordCount} total)
            </h3>
            <StockReportColumnControls menus={menus} allSurfaces />
            {menus.filteredRows.length > 0 ? (
              <Table mobileLayout="cards">
                <TableHeader className="sticky top-0 z-30 bg-background">
                  <TableRow>
                    <TableHead>ID</TableHead>
                    <TableHead>Location</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-end">Quantity</TableHead>
                    <TableHead className="text-end">Avg Rate</TableHead>
                    <TableHead className="text-end">Total Value</TableHead>
                    <TableHead>Last Updated</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {menus.filteredRows.map((rec) => (
                    <TableRow key={rec.id} className={rec.locationDeleted ? "opacity-50 line-through" : ""}>
                      <TableCell className="font-mono">{rec.id}</TableCell>
                      <TableCell>{rec.locationName}</TableCell>
                      <TableCell>
                        {rec.locationStatus === "Active" ? (
                          <span className="text-success-soft-foreground">Active</span>
                        ) : rec.locationStatus === "INACTIVE" ? (
                          <span className="text-warning-soft-foreground font-semibold">INACTIVE</span>
                        ) : (
                          <span className="text-destructive font-semibold">DELETED</span>
                        )}
                      </TableCell>
                      <TableCell className="text-end font-mono">{formatNumber(rec.quantity, 0)}</TableCell>
                      <TableCell className="text-end font-mono">{formatNumber(rec.averageRate)}</TableCell>
                      <TableCell className="text-end font-mono">{formatAmount(rec.totalValue)}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">{formatDateTime(rec.lastUpdated)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <p className="text-muted-foreground text-center py-4">
                {menus.active ? "No matching inventory records." : "No inventory records found for this item."}
              </p>
            )}
          </div>

          {/* Active Totals (what shows in closing balance) */}
          <div className="bg-success-soft p-4 rounded-lg border border-success-soft-border">
            <h3 className="font-semibold mb-2 text-success-soft-foreground">
              Active Locations Only (Closing Balance in Report)
            </h3>
            <div className="grid grid-cols-3 [&>*]:min-w-0 [&>*]:wrap-anywhere gap-4 text-center">
              <div>
                <div className="text-2xl font-bold font-mono text-success-soft-foreground">
                  {formatNumber(debugData.totals.activeQuantity)}
                </div>
                <div className="text-sm text-muted-foreground">Quantity</div>
              </div>
              <div>
                <div className="text-2xl font-bold font-mono text-success-soft-foreground">
                  {debugData.totals.activeQuantity > 0
                    ? formatNumber(debugData.totals.activeValue / debugData.totals.activeQuantity)
                    : "0.00"}
                </div>
                <div className="text-sm text-muted-foreground">Avg Rate</div>
              </div>
              <div>
                <div className="text-2xl font-bold font-mono text-success-soft-foreground">
                  {formatAmount(debugData.totals.activeValue)}
                </div>
                <div className="text-sm text-muted-foreground">Value</div>
              </div>
            </div>
          </div>

          {/* All Records Totals (for reference) */}
          {debugData.totals.recordCount > debugData.totals.activeRecordCount && (
            <div className="bg-muted/30 p-4 rounded-lg border border-muted">
              <h3 className="font-semibold mb-2 text-muted-foreground">
                All Records Including Deleted Locations (Old Incorrect Total)
              </h3>
              <div className="grid grid-cols-3 [&>*]:min-w-0 [&>*]:wrap-anywhere gap-4 text-center text-muted-foreground">
                <div>
                  <div className="text-xl font-mono">{formatNumber(debugData.totals.totalQuantity)}</div>
                  <div className="text-sm">Quantity</div>
                </div>
                <div>
                  <div className="text-xl font-mono">{formatNumber(debugData.totals.calculatedRate)}</div>
                  <div className="text-sm">Avg Rate</div>
                </div>
                <div>
                  <div className="text-xl font-mono">{formatAmount(debugData.totals.totalValue)}</div>
                  <div className="text-sm">Value</div>
                </div>
              </div>
            </div>
          )}

          <p className="text-xs text-muted-foreground">
            The closing balance now only counts inventory from active locations. Records from deleted locations are
            shown crossed out above for reference.
          </p>
        </div>
      ) : (
        <p className="text-muted-foreground text-center py-8">Unable to load inventory details.</p>
      )}
    </DialogContent>
  );
}
