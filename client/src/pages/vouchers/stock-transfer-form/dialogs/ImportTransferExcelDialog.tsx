/**
 * ImportTransferExcelDialog — extracted from StockTransferForm.tsx during the Phase 4 split.
 *
 * Props are the parent-scope bindings the block referenced; they were
 * discovered from compiler errors rather than guessed.
 */
import type { useStockTransferFormModel } from "../useStockTransferFormModel";

type StockTransferFormModel = ReturnType<typeof useStockTransferFormModel>;
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Upload, CheckCircle, XCircle, Download, FileSpreadsheet } from "lucide-react";
import { ImportTransferPreviewTable } from "./ImportTransferPreviewTable";
import { voidAsync } from "@/lib/voidAsync";

export function ImportTransferExcelDialog({
  downloadImportTemplate,
  handleImportFileChange,
  handleImportParse,
  handleImportSubmit,
  handleImportValidate,
  importDate,
  importDestLocation,
  importDialogOpen,
  importFile,
  importHasErrors,
  importIsValidated,
  importMutation,
  importNotes,
  importParseMutation,
  importPreview,
  importValidItemsCount,
  importValidateMutation,
  importValidationResult,
  locations,
  setImportDate,
  setImportDestLocation,
  setImportDialogOpen,
  setImportNotes,
}: {
  downloadImportTemplate: StockTransferFormModel["downloadImportTemplate"];
  handleImportFileChange: StockTransferFormModel["handleImportFileChange"];
  handleImportParse: StockTransferFormModel["handleImportParse"];
  handleImportSubmit: StockTransferFormModel["handleImportSubmit"];
  handleImportValidate: StockTransferFormModel["handleImportValidate"];
  importDate: StockTransferFormModel["importDate"];
  importDestLocation: StockTransferFormModel["importDestLocation"];
  importDialogOpen: StockTransferFormModel["importDialogOpen"];
  importFile: StockTransferFormModel["importFile"];
  importHasErrors: StockTransferFormModel["importHasErrors"];
  importIsValidated: StockTransferFormModel["importIsValidated"];
  importMutation: StockTransferFormModel["importMutation"];
  importNotes: StockTransferFormModel["importNotes"];
  importParseMutation: StockTransferFormModel["importParseMutation"];
  importPreview: StockTransferFormModel["importPreview"];
  importValidItemsCount: StockTransferFormModel["importValidItemsCount"];
  importValidateMutation: StockTransferFormModel["importValidateMutation"];
  importValidationResult: StockTransferFormModel["importValidationResult"];
  locations: StockTransferFormModel["locations"];
  setImportDate: StockTransferFormModel["setImportDate"];
  setImportDestLocation: StockTransferFormModel["setImportDestLocation"];
  setImportDialogOpen: StockTransferFormModel["setImportDialogOpen"];
  setImportNotes: StockTransferFormModel["setImportNotes"];
}) {
  return (
    <Dialog open={importDialogOpen} onOpenChange={setImportDialogOpen}>
      <DialogContent className="w-[95vw] sm:max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Upload className="h-5 w-5" />
            Import Stock Transfer from Excel
          </DialogTitle>
          <DialogDescription>
            Upload an Excel file with columns: Source Location, Barcode, Quantity. Each row can have a different source
            location.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex-1 w-full sm:w-auto">
              <Label htmlFor="import-file">Excel File</Label>
              <Input
                id="import-file"
                type="file"
                accept=".xlsx,.xls"
                onChange={handleImportFileChange}
                className="mt-1"
                data-testid="input-import-file"
              />
              {importFile && <p className="text-sm text-muted-foreground mt-1">Selected: {importFile.name}</p>}
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={voidAsync(downloadImportTemplate)}
              className="mt-6"
              data-testid="button-download-import-template"
            >
              <Download className="h-4 w-4 me-2" />
              Template
            </Button>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <Label htmlFor="import-dest-location">Destination Location</Label>
              <Select value={importDestLocation} onValueChange={setImportDestLocation}>
                <SelectTrigger id="import-dest-location" className="mt-1" data-testid="select-import-dest-location">
                  <SelectValue placeholder="Select destination..." />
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
              <Label htmlFor="import-date">Transfer Date</Label>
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
            <Label htmlFor="import-notes">Notes (Optional)</Label>
            <Textarea
              id="import-notes"
              value={importNotes}
              onChange={(e) => setImportNotes(e.target.value)}
              placeholder="Optional notes for this transfer..."
              rows={2}
              className="mt-1"
              data-testid="input-import-notes"
            />
          </div>
          {renderImportActions({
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
          })}
          {importValidationResult?.errors && importValidationResult.errors.length > 0 && (
            <div className="p-3 border border-destructive rounded-md bg-destructive/10">
              <p className="font-medium text-destructive mb-2">Validation Errors:</p>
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

function renderImportActions({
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
}: Pick<
  Parameters<typeof ImportTransferExcelDialog>[0],
  | "handleImportParse"
  | "importFile"
  | "importParseMutation"
  | "handleImportValidate"
  | "importPreview"
  | "importDestLocation"
  | "importValidateMutation"
  | "importIsValidated"
  | "importHasErrors"
  | "handleImportSubmit"
  | "importMutation"
  | "importValidItemsCount"
>) {
  return (
    <div className="flex gap-2 flex-wrap">
      <Button
        onClick={handleImportParse}
        disabled={!importFile || importParseMutation.isPending}
        variant="outline"
        data-testid="button-import-parse"
      >
        <FileSpreadsheet className="h-4 w-4 me-2" />
        {importParseMutation.isPending ? "Parsing..." : "Parse File"}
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
        {importValidateMutation.isPending ? "Validating..." : "Validate"}
      </Button>
      <Button
        onClick={handleImportSubmit}
        disabled={!importIsValidated || importMutation.isPending}
        data-testid="button-import-submit"
      >
        <Upload className="h-4 w-4 me-2" />
        {importMutation.isPending
          ? "Importing..."
          : importHasErrors
            ? `Import Transfer (${importValidItemsCount} valid)`
            : "Import Transfer"}
      </Button>
    </div>
  );
}
