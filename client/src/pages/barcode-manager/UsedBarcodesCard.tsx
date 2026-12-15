// The "Used Barcodes" card of the Barcode Manager page.
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Check } from "lucide-react";
import { StockReportColumnControls } from "../stock-ledger/stockReportColumnMenus";
import type { useBarcodeManagerState } from "./useBarcodeManagerState";

export function UsedBarcodesCard({
  usedBarcodes,
  usedMenus,
  visibleUsedBarcodes,
  showMoreUsed,
  formatDisplayDate,
}: Pick<
  ReturnType<typeof useBarcodeManagerState>,
  "usedBarcodes" | "usedMenus" | "visibleUsedBarcodes" | "showMoreUsed" | "formatDisplayDate"
>) {
  return (
    <Card className="p-4 md:p-6">
      <h2 className="text-lg font-semibold mb-4">Used Barcodes ({usedBarcodes.length})</h2>
      <p className="text-sm text-muted-foreground mb-4">These barcodes have been scanned and added to inventory</p>
      <StockReportColumnControls menus={usedMenus} note="" />
      <Table mobileLayout="cards">
        <TableHeader className="sticky top-0 z-30 bg-background">
          <TableRow>
            <TableHead>{usedMenus.render("barcode", "desktop")}</TableHead>
            <TableHead>{usedMenus.render("status", "desktop")}</TableHead>
            <TableHead>{usedMenus.render("created", "desktop")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {visibleUsedBarcodes.length === 0 && (
            <TableRow>
              <TableCell colSpan={3} className="py-6 text-center text-muted-foreground">
                No used barcodes match.
              </TableCell>
            </TableRow>
          )}
          {visibleUsedBarcodes.map((barcode) => (
            <TableRow key={barcode.id}>
              <TableCell className="font-mono">{barcode.barcode}</TableCell>
              <TableCell>
                <Badge variant="default">
                  <Check className="h-3 w-3 me-1" />
                  In Inventory
                </Badge>
              </TableCell>
              <TableCell>{formatDisplayDate(barcode.createdAt)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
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
