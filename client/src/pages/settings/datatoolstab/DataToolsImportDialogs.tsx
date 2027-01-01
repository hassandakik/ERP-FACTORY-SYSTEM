import type { ReactNode } from "react";
import { useForm } from "react-hook-form";
import { FormDialog } from "@/components/form-dialog/FormDialog";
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

  const form = useForm();

  return (
    <FormDialog
      open={stockImportOpen}
      onOpenChange={handleStockDialogClose}
      form={form}
      confirmDiscard={false}
      onSubmit={handleStockImport}
      pending={isImportingStock}
      submit={{
        disabled: stockPreview.length === 0 || stockErrors.length > 0 || stockImportComplete,
        label: t("settings-data-tools.importStock"),
        pendingLabel: t("settings-data-tools.importing"),
        testId: "button-submit-stock-import",
      }}
      title={t("settings-data-tools.importStockFromExcel")}
      description={t("settings-data-tools.uploadAnExcelFile")}
      contentClassName="max-w-2xl max-h-[80vh] overflow-y-auto"
      cancel={{ label: t("settings-data-tools.close") }}
    >
      <div>
        <Button
          type="button"
          variant="outline"
          onClick={voidAsync(downloadStockTemplate)}
          size="sm"
          data-testid="button-download-stock-template"
        >
          <Download className="h-4 w-4 me-2" />
          {t("settings-data-tools.downloadTemplate")}
        </Button>
      </div>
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
        <StockImportNotice>
          {tNode("settings-data-tools.recordsReadyToImport", { count: stockPreview.length })}
        </StockImportNotice>
      )}
      {stockImportComplete && (
        <StockImportNotice>{t("settings-data-tools.stockImportedSuccessfully")}</StockImportNotice>
      )}
    </FormDialog>
  );
}

function StockImportNotice({ children }: { children: ReactNode }) {
  return (
    <Alert>
      <Package className="h-4 w-4" />
      <AlertDescription>{children}</AlertDescription>
    </Alert>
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
