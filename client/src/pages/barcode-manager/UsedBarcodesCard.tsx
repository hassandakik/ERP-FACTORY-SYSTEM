// The "Used Barcodes" card of the Barcode Manager page.
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { Badge } from "@/components/ui/badge";
import { Check } from "lucide-react";
import { StockReportColumnControls } from "../stock-ledger/stockReportColumnMenus";
import type { useBarcodeManagerState } from "./useBarcodeManagerState";

type BarcodeManagerState = ReturnType<typeof useBarcodeManagerState>;
type UsedBarcode = BarcodeManagerState["visibleUsedBarcodes"][number];

function usedBarcodeColumns(
  usedMenus: BarcodeManagerState["usedMenus"],
  formatDisplayDate: BarcodeManagerState["formatDisplayDate"]
): DataTableColumn<UsedBarcode>[] {
  return [
    {
      id: "barcode",
      header: usedMenus.render("barcode", "desktop"),
      className: "font-mono",
      cell: (barcode) => barcode.barcode,
    },
    {
      id: "status",
      header: usedMenus.render("status", "desktop"),
      cell: () => (
        <Badge variant="default">
          <Check className="h-3 w-3 me-1" />
          In Inventory
        </Badge>
      ),
    },
    {
      id: "created",
      header: usedMenus.render("created", "desktop"),
      cell: (barcode) => formatDisplayDate(barcode.createdAt),
    },
  ];
}

export function UsedBarcodesCard({
  usedBarcodes,
  usedMenus,
  visibleUsedBarcodes,
  showMoreUsed,
  formatDisplayDate,
}: Pick<
  BarcodeManagerState,
  "usedBarcodes" | "usedMenus" | "visibleUsedBarcodes" | "showMoreUsed" | "formatDisplayDate"
>) {
  return (
    <Card className="p-4 md:p-6">
      <h2 className="text-lg font-semibold mb-4">Used Barcodes ({usedBarcodes.length})</h2>
      <p className="text-sm text-muted-foreground mb-4">These barcodes have been scanned and added to inventory</p>
      <StockReportColumnControls menus={usedMenus} note="" />
      <DataTable
        columns={usedBarcodeColumns(usedMenus, formatDisplayDate)}
        rows={visibleUsedBarcodes}
        rowKey={(barcode) => barcode.id}
        emptyMessage="No used barcodes match."
      />
      {usedMenus.filteredRows.length > visibleUsedBarcodes.length && (
        <div className="flex flex-wrap items-center gap-3 mt-4">
          <p className="text-sm text-muted-foreground">
            Showing {visibleUsedBarcodes.length} of {usedMenus.filteredRows.length} matching used barcodes
          </p>
          <Button type="button" variant="outline" size="sm" onClick={showMoreUsed}>
            Show more
          </Button>
        </div>
      )}
    </Card>
  );
}
