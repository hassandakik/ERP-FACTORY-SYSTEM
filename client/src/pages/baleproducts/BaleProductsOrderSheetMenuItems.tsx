// Order-sheet export and import items of the Bale Products "Actions" menu.
import { Download, FileSpreadsheet, Upload } from "lucide-react";
import { DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { voidAsync } from "@/lib/voidAsync";
import type { useBaleProductsModel } from "./useBaleProductsModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { baleproductsCatalog } from "@/i18n/catalog/baleproducts";

export function BaleProductsOrderSheetMenuItems({ model }: { model: ReturnType<typeof useBaleProductsModel> }) {
  const { t } = useModuleTranslation(baleproductsCatalog);
  const {
    handleExportExcel,
    handleExportNoPrices,
    handleExportSources,
    handleDownloadTemplate,
    canChangeExistingRecords,
    fileInputRef,
  } = model;
  return (
    <>
      <DropdownMenuLabel className="text-xs text-muted-foreground">{t("baleproducts.makeOrder")}</DropdownMenuLabel>
      <DropdownMenuItem onClick={voidAsync(() => handleExportExcel("selling"))} data-testid="menu-export-selling-price">
        <FileSpreadsheet className="h-4 w-4 me-2" />
        {t("baleproducts.sellingPrice")}
      </DropdownMenuItem>

      <DropdownMenuItem onClick={voidAsync(handleExportNoPrices)} data-testid="menu-export-no-prices">
        <FileSpreadsheet className="h-4 w-4 me-2" />
        {t("baleproducts.noPrices")}
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuLabel className="text-xs text-muted-foreground">
        {t("baleproducts.importTemplate")}
      </DropdownMenuLabel>
      <DropdownMenuItem onClick={voidAsync(handleExportSources)} data-testid="menu-export-product-sources">
        <FileSpreadsheet className="h-4 w-4 me-2" />
        {t("baleproducts.exportProductSources")}
      </DropdownMenuItem>
      <DropdownMenuItem onClick={voidAsync(handleDownloadTemplate)} data-testid="menu-download-template">
        <Download className="h-4 w-4 me-2" />
        {t("baleproducts.downloadTemplate")}
      </DropdownMenuItem>
      {canChangeExistingRecords && (
        <DropdownMenuItem onClick={() => fileInputRef.current?.click()} data-testid="menu-import-excel">
          <Upload className="h-4 w-4 me-2" />
          {t("baleproducts.importExcel")}
        </DropdownMenuItem>
      )}
    </>
  );
}
