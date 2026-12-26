import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AlertTriangle, Download, Package } from "lucide-react";
import { BulkRenameTab } from "../BulkRenameTab";
import { useOpenOnRequest } from "./useOpenOnRequest";
import { useStockImport } from "./useStockImport";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsDataToolsCatalog } from "@/i18n/catalog/settings-data-tools";

export interface StockImportDialogProps {
  /** The location chosen on the Import stock card. */
  locationId: string;
  /** Bump to open the dialog. */
  openRequest: number;
}

/** Rows that cannot be imported. */
function StockImportErrors({ stockErrors }: { stockErrors: string[] }) {
  const { tNode } = useModuleTranslation(settingsDataToolsCatalog);
  return (
    <Alert variant="destructive">
      <AlertTriangle className="h-4 w-4" />
      <AlertDescription>
        <div className="font-semibold mb-2">
          {tNode("settings-data-tools.validationErrorS", { count: stockErrors.length })}
        </div>
        <ul className="list-disc list-inside space-y-1">
          {stockErrors.slice(0, 5).map((error, index) => (
            <li key={index} className="text-sm">
              {error}
            </li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  );
}

export function StockImportDialog({ locationId, openRequest }: StockImportDialogProps) {
  const { t, tNode } = useModuleTranslation(settingsDataToolsCatalog);
  const { open: stockImportOpen, setOpen: setStockImportOpen } = useOpenOnRequest(openRequest);
  const {
    file: stockFile,
    preview: stockPreview,
    errors: stockErrors,
    isImporting: isImportingStock,
    isComplete: stockImportComplete,
    downloadTemplate: downloadStockTemplate,
    handleFileChange: handleStockFileChange,
    submit: handleStockImport,
    reset,
  } = useStockImport(locationId);
  const handleStockDialogClose = () => {
    setStockImportOpen(false);
    reset();
  };

  return (
    <Dialog open={stockImportOpen} onOpenChange={handleStockDialogClose}>
      <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("settings-data-tools.importStockFromExcel")}</DialogTitle>
          <DialogDescription>{t("settings-data-tools.uploadAnExcelFile")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <Button
            variant="outline"
            onClick={voidAsync(downloadStockTemplate)}
            size="sm"
            data-testid="button-download-stock-template"
          >
            <Download className="h-4 w-4 me-2" />
            {t("settings-data-tools.downloadTemplate")}
          </Button>
          <div className="space-y-2">
            <Label htmlFor="stock-file">{t("settings-data-tools.selectExcelFile")}</Label>
            <Input
              id="stock-file"
              type="file"
              accept=".xlsx,.xls"
              onChange={voidAsync(handleStockFileChange)}
              disabled={isImportingStock || stockImportComplete}
              data-testid="input-stock-file"
            />
            {stockFile && (
              <p className="text-sm text-muted-foreground">
                {tNode("settings-data-tools.selected", { name: stockFile.name })}
              </p>
            )}
          </div>
          {stockErrors.length > 0 && <StockImportErrors stockErrors={stockErrors} />}
          {stockPreview.length > 0 && stockErrors.length === 0 && (
            <Alert>
              <Package className="h-4 w-4" />
              <AlertDescription>
                {tNode("settings-data-tools.recordsReadyToImport", { count: stockPreview.length })}
              </AlertDescription>
            </Alert>
          )}
          {stockImportComplete && (
            <Alert>
              <Package className="h-4 w-4" />
              <AlertDescription>{t("settings-data-tools.stockImportedSuccessfully")}</AlertDescription>
            </Alert>
          )}
          <div className="flex gap-2 justify-end">
            <Button variant="outline" onClick={handleStockDialogClose} disabled={isImportingStock}>
              {t("settings-data-tools.close")}
            </Button>
            <Button
              onClick={voidAsync(handleStockImport)}
              disabled={stockPreview.length === 0 || stockErrors.length > 0 || isImportingStock || stockImportComplete}
              data-testid="button-submit-stock-import"
            >
              {isImportingStock ? t("settings-data-tools.importing") : t("settings-data-tools.importStock")}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function BulkRenameDialog({ openRequest }: { openRequest: number }) {
  const { t } = useModuleTranslation(settingsDataToolsCatalog);
  const { open: bulkRenameOpen, setOpen: setBulkRenameOpen } = useOpenOnRequest(openRequest);
  return (
    <Dialog open={bulkRenameOpen} onOpenChange={setBulkRenameOpen}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("settings-data-tools.bulkRenameStockItems")}</DialogTitle>
          <DialogDescription>{t("settings-data-tools.findAndReplaceText")}</DialogDescription>
        </DialogHeader>
        <BulkRenameTab />
      </DialogContent>
    </Dialog>
  );
}
