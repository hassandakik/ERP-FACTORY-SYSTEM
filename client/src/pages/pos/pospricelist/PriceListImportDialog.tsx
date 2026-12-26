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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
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
              <Table mobileLayout="cards">
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-28">{t("pos.priceListImportDialog.code")}</TableHead>
                    <TableHead>{t("pos.priceListImportDialog.itemName")}</TableHead>
                    <TableHead>{t("pos.priceListImportDialog.location")}</TableHead>
                    <TableHead className="text-end">{t("pos.priceListImportDialog.newPrice")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {importPreview.slice(0, 200).flatMap((item) =>
                    item.changes.map((c, i) => (
                      <TableRow key={`${item.barcode}-${c.locationId}`}>
                        {i === 0 ? (
                          <>
                            <TableCell className="font-mono text-xs" rowSpan={item.changes.length}>
                              {item.barcode}
                            </TableCell>
                            <TableCell className="text-sm" rowSpan={item.changes.length}>
                              {item.name}
                            </TableCell>
                          </>
                        ) : null}
                        <TableCell>
                          <Badge variant="secondary" className="text-xs">
                            {c.locationName}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-end font-semibold tabular-nums">{c.price}</TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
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
