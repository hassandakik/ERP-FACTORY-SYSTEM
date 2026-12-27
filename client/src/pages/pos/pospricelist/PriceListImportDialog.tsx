/**
 * Import preview dialog for the POS Price List bulk price upload.
 *
 * Split out of POSPriceList.tsx unchanged: the dialog stays locked while an
 * upload is in flight, item rows still span their per-location changes, and
 * only the first 200 items are rendered with the same overflow note.
 */
import { AlertCircle, Upload } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { DataTable } from "@/components/ui/data-table";
import type { PosPriceListModel } from "./usePosPriceListModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";
import { voidAsync } from "@/lib/voidAsync";

export function PriceListImportDialog({ model }: { model: PosPriceListModel }) {
  const { t, tNode } = useModuleTranslation(posCatalog);

  const { importPreview, importError, importing } = model;
  return (
    <Dialog
      open={model.importDialogOpen}
      onOpenChange={(open) => {
        if (!importing) {
          model.setImportDialogOpen(open);
          if (!open) model.closeImportDialog();
        }
      }}
    >
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Upload className="w-4 h-4" />
            {t("pos.priceListImportDialog.importPriceListPreview")}
          </DialogTitle>
        </DialogHeader>

        {importError && (
          <Alert variant="destructive">
            <AlertCircle className="w-4 h-4" />
            <AlertDescription>{importError}</AlertDescription>
          </Alert>
        )}

        {importPreview.length > 0 && (
          <>
            <p className="text-sm text-muted-foreground">
              {t("pos.priceListImportDialog.readyToUpdate")}{" "}
              <span className="font-semibold text-foreground">
                {tNode("pos.priceListImportDialog.items", { count: importPreview.length })}
              </span>{" "}
              {t("pos.priceListImportDialog.across")}{" "}
              <span className="font-semibold text-foreground">
                {new Set(importPreview.flatMap((r) => r.changes.map((c) => c.locationId))).size}{" "}
                {t("pos.priceListImportDialog.locationS")}
              </span>
              {t("pos.priceListImportDialog.reviewTheChangesBelowBeforeConfirming")}
            </p>
            <ScrollArea className="h-72 rounded-md border">
              <ImportedPricesTable importPreview={importPreview} />
              {importPreview.length > 200 && (
                <p className="text-xs text-muted-foreground text-center py-2">
                  {t("pos.priceListImportDialog.showingFirst200Items")}
                </p>
              )}
            </ScrollArea>
          </>
        )}

        <DialogFooter className="gap-2">
          <Button
            variant="outline"
            onClick={model.closeImportDialog}
            disabled={importing}
            data-testid="button-import-cancel"
          >
            {t("pos.priceListImportDialog.cancel")}
          </Button>
          <Button
            onClick={voidAsync(model.handleImportSubmit)}
            disabled={importing || importPreview.length === 0}
            data-testid="button-import-confirm"
          >
            {importing ? t("pos.uploading") : t("pos.confirmUploadItems", { count: String(importPreview.length) })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** One line per new location price; the item's code and name span its lines. */
function ImportedPricesTable({ importPreview }: Pick<PosPriceListModel, "importPreview">) {
  const { t } = useModuleTranslation(posCatalog);
  const rows = importPreview
    .slice(0, 200)
    .flatMap((item) => item.changes.map((change, i) => ({ item, change, span: i === 0 ? item.changes.length : 0 })));
  return (
    <DataTable
      rows={rows}
      rowKey={({ item, change }) => `${item.barcode}-${change.locationId}`}
      columns={[
        {
          id: "code",
          header: t("pos.priceListImportDialog.code"),
          headerClassName: "w-28",
          className: "font-mono text-xs",
          rowSpan: (row) => row.span,
          cell: ({ item }) => item.barcode,
        },
        {
          id: "name",
          header: t("pos.priceListImportDialog.itemName"),
          className: "text-sm",
          rowSpan: (row) => row.span,
          phone: "title",
          cell: ({ item }) => item.name,
        },
        {
          id: "location",
          header: t("pos.priceListImportDialog.location"),
          cell: ({ change }) => (
            <Badge variant="secondary" className="text-xs">
              {change.locationName}
            </Badge>
          ),
        },
        {
          id: "price",
          header: t("pos.priceListImportDialog.newPrice"),
          numeric: true,
          className: "font-semibold",
          cell: ({ change }) => change.price,
        },
      ]}
    />
  );
}
