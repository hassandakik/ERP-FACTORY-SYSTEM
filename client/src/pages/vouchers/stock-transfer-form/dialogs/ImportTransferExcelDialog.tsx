import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Upload, CheckCircle, XCircle, Download, FileSpreadsheet } from "lucide-react";
import { ImportTransferPreviewTable } from "./ImportTransferPreviewTable";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog, VouchersMessage } from "@/i18n/catalog/vouchers";
import type { Location } from "../../stocktransferform/types";
import type { TransferExcelImport } from "./useTransferExcelImport";

export function ImportTransferExcelDialog({
  excelImport,
  locations,
  open,
  setOpen,
}: {
  excelImport: TransferExcelImport;
  locations: readonly Location[];
  open: boolean;
  setOpen: (open: boolean) => void;
}) {
  const { t, tNode } = useModuleTranslation(vouchersCatalog);
  const {
    downloadImportTemplate,
    handleImportFileChange,
    importDate,
    importDestLocation,
    importFile,
    importNotes,
    importPreview,
    importValidationResult,
    setImportDate,
    setImportDestLocation,
    setImportNotes,
  } = excelImport;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="w-[95vw] sm:max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Upload className="h-5 w-5" />
            {t("vouchers.importStockTransferFrom")}
          </DialogTitle>
          <DialogDescription>{t("vouchers.uploadAnExcelFile")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex-1 w-full sm:w-auto">
              <Label htmlFor="import-file">{t("vouchers.excelFile")}</Label>
              <Input
                id="import-file"
                type="file"
                accept=".xlsx,.xls"
                onChange={handleImportFileChange}
                className="mt-1"
                data-testid="input-import-file"
              />
              {importFile && (
                <p className="text-sm text-muted-foreground mt-1">
                  {tNode("vouchers.selected", { name: importFile.name })}
                </p>
              )}
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={voidAsync(downloadImportTemplate)}
              className="mt-6"
              data-testid="button-download-import-template"
            >
              <Download className="h-4 w-4 me-2" />
              {t("vouchers.template")}
            </Button>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <Label htmlFor="import-dest-location">{t("vouchers.destinationLocation2")}</Label>
              <Select value={importDestLocation} onValueChange={setImportDestLocation}>
                <SelectTrigger id="import-dest-location" className="mt-1" data-testid="select-import-dest-location">
                  <SelectValue placeholder={t("vouchers.selectDestination")} />
                </SelectTrigger>
                <SelectContent>
                  {[...locations]
                    .sort((a, b) => (a.name || "").localeCompare(b.name || ""))
                    .map((location) => (
                      <SelectItem key={location.id} value={location.id.toString()}>
                        {location.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="import-date">{t("vouchers.transferDate")}</Label>
              <Input
                id="import-date"
                type="date"
                value={importDate}
                onChange={(e) => setImportDate(e.target.value)}
                className="mt-1"
                data-testid="input-import-date"
              />
            </div>
          </div>
          <div>
            <Label htmlFor="import-notes">{t("vouchers.notesOptional2")}</Label>
            <Textarea
              id="import-notes"
              value={importNotes}
              onChange={(e) => setImportNotes(e.target.value)}
              placeholder={t("vouchers.optionalNotesForThis")}
              rows={2}
              className="mt-1"
              data-testid="input-import-notes"
            />
          </div>
          <ImportActions excelImport={excelImport} />
          {importValidationResult?.errors && importValidationResult.errors.length > 0 && (
            <div className="p-3 border border-destructive rounded-md bg-destructive/10">
              <p className="font-medium text-destructive mb-2">{t("vouchers.validationErrors")}</p>
              <ul className="list-disc list-inside space-y-1">
                {importValidationResult.errors.map((error: string, index: number) => (
                  <li key={index} className="text-sm text-destructive">
                    {error}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {importPreview && (
            <ImportTransferPreviewTable importPreview={importPreview} importValidationResult={importValidationResult} />
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ImportActions({ excelImport }: { excelImport: TransferExcelImport }) {
  const {
    handleImportParse,
    importFile,
    importParseMutation,
    handleImportValidate,
    importPreview,
    importDestLocation,
    importValidateMutation,
    importIsValidated,
    importHasErrors,
    handleImportSubmit,
    importMutation,
    importValidItemsCount,
  } = excelImport;
  return (
    <div className="flex gap-2 flex-wrap">
      <Button
        onClick={handleImportParse}
        disabled={!importFile || importParseMutation.isPending}
        variant="outline"
        data-testid="button-import-parse"
      >
        <FileSpreadsheet className="h-4 w-4 me-2" />
        {importParseMutation.isPending ? (
          <VouchersMessage k="vouchers.parsing" />
        ) : (
          <VouchersMessage k="vouchers.parseFile" />
        )}
      </Button>
      <Button
        onClick={handleImportValidate}
        disabled={!importPreview || !importDestLocation || importValidateMutation.isPending}
        variant="outline"
        data-testid="button-import-validate"
      >
        {importIsValidated ? (
          importHasErrors ? (
            <XCircle className="h-4 w-4 me-2 text-destructive" />
          ) : (
            <CheckCircle className="h-4 w-4 me-2 text-success-soft-foreground" />
          )
        ) : null}
        {importValidateMutation.isPending ? (
          <VouchersMessage k="vouchers.validating" />
        ) : (
          <VouchersMessage k="vouchers.validate" />
        )}
      </Button>
      <Button
        onClick={handleImportSubmit}
        disabled={!importIsValidated || importMutation.isPending}
        data-testid="button-import-submit"
      >
        <Upload className="h-4 w-4 me-2" />
        {importMutation.isPending ? (
          <VouchersMessage k="vouchers.importing" />
        ) : importHasErrors ? (
          <VouchersMessage
            k="vouchers.importTransferValid"
            params={{ importValidItemsCount: String(importValidItemsCount) }}
          />
        ) : (
          <VouchersMessage k="vouchers.importTransfer" />
        )}
      </Button>
    </div>
  );
}
