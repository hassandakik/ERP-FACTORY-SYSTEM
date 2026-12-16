// Order-sheet export and import items of the Bale Products "Actions" menu.
import { Download, FileSpreadsheet, Upload } from "lucide-react";
import { DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { voidAsync } from "@/lib/voidAsync";
import type { useBaleProductsModel } from "./useBaleProductsModel";

export function BaleProductsOrderSheetMenuItems({ model }: { model: ReturnType<typeof useBaleProductsModel> }) {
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
      <DropdownMenuLabel className="text-xs text-muted-foreground">Make Your Order</DropdownMenuLabel>
      <DropdownMenuItem onClick={voidAsync(() => handleExportExcel("selling"))} data-testid="menu-export-selling-price">
        <FileSpreadsheet className="h-4 w-4 me-2" />
        Selling Price
      </DropdownMenuItem>
      <DropdownMenuItem
        onClick={voidAsync(() => handleExportExcel("production"))}
        data-testid="menu-export-production-price"
      >
        <FileSpreadsheet className="h-4 w-4 me-2" />
        Production Price
      </DropdownMenuItem>
      <DropdownMenuItem onClick={voidAsync(handleExportNoPrices)} data-testid="menu-export-no-prices">
        <FileSpreadsheet className="h-4 w-4 me-2" />
        No Prices
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuLabel className="text-xs text-muted-foreground">Import / Template</DropdownMenuLabel>
      <DropdownMenuItem onClick={voidAsync(handleExportSources)} data-testid="menu-export-product-sources">
        <FileSpreadsheet className="h-4 w-4 me-2" />
        Export Product Sources
      </DropdownMenuItem>
      <DropdownMenuItem onClick={voidAsync(handleDownloadTemplate)} data-testid="menu-download-template">
        <Download className="h-4 w-4 me-2" />
        Download Template
      </DropdownMenuItem>
      {canChangeExistingRecords && (
        <DropdownMenuItem onClick={() => fileInputRef.current?.click()} data-testid="menu-import-excel">
          <Upload className="h-4 w-4 me-2" />
          Import Excel
        </DropdownMenuItem>
      )}
    </>
  );
}
