/**
 * PrintBarcodesDialog — extracted from FactoryLocationInventory.tsx during the Phase 4 split.
 *
 * Props are the parent-scope bindings the block referenced; they were
 * discovered from compiler errors rather than guessed.
 */
import type { ReprintBaleRow } from "@/pages/factory/factorylocationinventory/useFactoryLocationReprint";
import type { DataTableColumn } from "@/components/ui/data-table";
import type { useFactoryLocationInventory } from "../../factorylocationinventory/FactoryLocationInventoryModel";

type FactoryLocationInventoryModel = ReturnType<typeof useFactoryLocationInventory>;
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Printer } from "lucide-react";
import { DataTable } from "@/components/ui/data-table";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog, FactoryStockMessage } from "@/i18n/catalog/factory-stock";

const PRINT_BARCODES_DIALOG_COLUMNS: DataTableColumn<ReprintBaleRow>[] = [
  {
    id: "referenceNo",
    header: <FactoryStockMessage k="factory-stock.referenceNo" />,
    className: "font-mono text-muted-foreground",
    cell: (row) => row.bale.referenceNumber || row.bale.baleCode,
  },
  {
    id: "kg",
    header: "KG",
    numeric: true,
    className: "font-mono",
    cell: (row) => Number(row.bale.weightKg ?? 0).toFixed(1),
  },
  {
    id: "pcs",
    header: <FactoryStockMessage k="factory-stock.pcs" />,
    numeric: true,
    className: "font-mono",
    cell: (row) => row.bale.quantity,
  },
];

export function PrintBarcodesDialog({
  handleDoPrint,
  reprintBales,
  reprintDialogOpen,
  reprintLoading,
  reprintProduct,
  selectedLocation,
  setReprintBales,
  setReprintDialogOpen,
  setReprintProduct,
}: {
  handleDoPrint: FactoryLocationInventoryModel["handleDoPrint"];
  reprintBales: FactoryLocationInventoryModel["reprintBales"];
  reprintDialogOpen: FactoryLocationInventoryModel["reprintDialogOpen"];
  reprintLoading: FactoryLocationInventoryModel["reprintLoading"];
  reprintProduct: FactoryLocationInventoryModel["reprintProduct"];
  selectedLocation: FactoryLocationInventoryModel["selectedLocation"];
  setReprintBales: FactoryLocationInventoryModel["setReprintBales"];
  setReprintDialogOpen: FactoryLocationInventoryModel["setReprintDialogOpen"];
  setReprintProduct: FactoryLocationInventoryModel["setReprintProduct"];
}) {
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
  return (
    <Dialog
      open={reprintDialogOpen}
      onOpenChange={(open) => {
        if (!open) {
          setReprintDialogOpen(false);
          setReprintBales([]);
          setReprintProduct(null);
        }
      }}
    >
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle data-testid="text-reprint-dialog-title">
            {tNode("factory-stock.printBarcodes2", { value: reprintProduct ? ` — ${reprintProduct.productName}` : "" })}
          </DialogTitle>
          <DialogDescription>
            {reprintLoading
              ? t("factory-stock.loadingBales2")
              : t("factory-stock.baleSInStock", {
                  count: String(reprintBales.length),
                  name: String(selectedLocation?.name ?? t("factory-stock.selectedLocation")),
                })}
          </DialogDescription>
        </DialogHeader>
        {reprintLoading ? (
          <div className="space-y-2 py-2">
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-full" />
          </div>
        ) : reprintBales.length > 0 ? (
          <div className="overflow-auto max-h-[260px] rounded-md border max-sm:max-h-none max-sm:overflow-visible">
            <DataTable
              columns={PRINT_BARCODES_DIALOG_COLUMNS}
              rows={reprintBales}
              rowKey={(row) => row.bale.id}
              rowProps={(row) => ({ className: "h-9", "data-testid": `row-reprint-bale-${row.bale.id}` })}
              mobileLayout="scroll"
              wrapperClassName="rounded-none border-0"
            />
          </div>
        ) : (
          <p className="text-sm text-muted-foreground py-2">{t("factory-stock.noInStockBales")}</p>
        )}
        <DialogFooter className="gap-2">
          <Button
            variant="outline"
            onClick={() => {
              setReprintDialogOpen(false);
              setReprintBales([]);
              setReprintProduct(null);
            }}
            data-testid="button-reprint-cancel"
          >
            {t("factory-stock.cancel")}
          </Button>
          <Button
            onClick={voidAsync(handleDoPrint)}
            disabled={reprintLoading || reprintBales.length === 0}
            data-testid="button-reprint-confirm"
          >
            <Printer className="h-4 w-4 me-1.5" />
            {tNode("factory-stock.print2", {
              value: reprintBales.length > 0 ? t("factory-stock.labelS", { count: String(reprintBales.length) }) : "",
            })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
