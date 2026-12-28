// The "Used Barcodes" card of the Barcode Manager page.
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { Badge } from "@/components/ui/badge";
import { Check } from "lucide-react";
import { StockReportColumnControls } from "../stock-ledger/stockReportColumnMenus";
import type { useBarcodeManagerState } from "./useBarcodeManagerState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { barcodeManagerCatalog, BarcodeManagerMessage } from "@/i18n/catalog/barcode-manager";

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
          <BarcodeManagerMessage k="barcode-manager.inventory" />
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
  const { t, tNode } = useModuleTranslation(barcodeManagerCatalog);
  return (
    <Card className="p-4 md:p-6">
      <h2 className="text-lg font-semibold mb-4">
        {tNode("barcode-manager.usedBarcodes", { count: usedBarcodes.length })}
      </h2>
      <p className="text-sm text-muted-foreground mb-4">{t("barcode-manager.theseBarcodesScanned")}</p>
      <StockReportColumnControls menus={usedMenus} phoneBreakpoint="sm" note="" />
      <DataTable
        columns={usedBarcodeColumns(usedMenus, formatDisplayDate)}
        rows={visibleUsedBarcodes}
        rowKey={(barcode) => barcode.id}
        emptyMessage={t("barcode-manager.noUsedBarcodesMatch")}
      />
      {usedMenus.filteredRows.length > visibleUsedBarcodes.length && (
        <div className="flex flex-wrap items-center gap-3 mt-4">
          <p className="text-sm text-muted-foreground">
            {tNode("barcode-manager.showingMatchingUsed", {
              count: visibleUsedBarcodes.length,
              count2: usedMenus.filteredRows.length,
            })}
          </p>
          <Button type="button" variant="outline" size="sm" onClick={showMoreUsed}>
            {t("barcode-manager.showMore")}
          </Button>
        </div>
      )}
    </Card>
  );
}
