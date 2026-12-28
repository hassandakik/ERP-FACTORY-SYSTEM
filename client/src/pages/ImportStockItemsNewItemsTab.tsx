// Extracted from ./ImportStockItems.tsx to keep that module under the source-size cap.
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AlertCircle, CheckCircle2, Download, Upload } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useNewItemsTabState } from "./useNewItemsTabState";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { importStockItemsCatalog } from "@/i18n/catalog/import-stock-items";

// ═════════════════════════════════════════════════════════════════════════════
// New Items tab
// ═════════════════════════════════════════════════════════════════════════════

export function NewItemsTab() {
  const { t, tNode } = useModuleTranslation(importStockItemsCatalog);
  const {
    downloadTemplate,
    errors,
    file,
    handleFileChange,
    handleImport,
    importComplete,
    isProcessing,
    previewData,
    setErrors,
    setFile,
    setImportComplete,
    setPreviewData,
  } = useNewItemsTabState();

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>{t("import-stock-items.uploadExcelFile")}</CardTitle>
          <CardDescription>{t("import-stock-items.downloadTheTemplateFill")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Button variant="outline" onClick={voidAsync(downloadTemplate)} data-testid="button-download-template">
            <Download className="h-4 w-4 me-2" />
            {t("import-stock-items.downloadTemplate")}
          </Button>
          <div className="space-y-2">
            <Label htmlFor="file-upload">{t("import-stock-items.selectExcelFile")}</Label>
            <Input
              id="file-upload"
              type="file"
              accept=".xlsx,.xls"
              onChange={voidAsync(handleFileChange)}
              disabled={isProcessing || importComplete}
              data-testid="input-file-upload"
            />
            {file && (
              <p className="text-sm text-muted-foreground">
                {tNode("import-stock-items.selected", { name: file.name })}
              </p>
            )}
          </div>
          {errors.length > 0 && <ValidationErrorsAlert errors={errors} />}
          {importComplete && (
            <Alert>
              <CheckCircle2 className="h-4 w-4" />
              <AlertDescription>
                {tNode("import-stock-items.importCompletedSuccessfullySto", { count: previewData.length })}
              </AlertDescription>
            </Alert>
          )}
        </CardContent>
      </Card>

      {previewData.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>{tNode("import-stock-items.previewItems", { count: previewData.length })}</CardTitle>
            <CardDescription>{t("import-stock-items.reviewTheDataBefore")}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="border rounded-md overflow-auto max-h-96">
              <MobileCardsTable className="w-full">
                <NewItemsTableHead />
                <tbody>
                  {previewData.slice(0, 50).map((item, i) => (
                    <tr key={i} className="border-b last:border-b-0">
                      <td className="p-2 text-sm">{item.code}</td>
                      <td className="p-2 text-sm">{item.name}</td>
                      <td className="p-2 text-sm">{item.unit}</td>
                      <td className="p-2 text-sm text-muted-foreground">{item.stockGroupCode || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </MobileCardsTable>
              {previewData.length > 50 && (
                <div className="p-2 text-center text-sm text-muted-foreground border-t">
                  {tNode("import-stock-items.andMoreItems", { value: previewData.length - 50 })}
                </div>
              )}
            </div>
            <div className="flex gap-4 mt-4">
              <Button
                onClick={voidAsync(handleImport)}
                disabled={isProcessing || errors.length > 0 || importComplete}
                data-testid="button-import"
              >
                <Upload className="h-4 w-4 me-2" />
                {isProcessing ? t("import-stock-items.importing") : t("import-stock-items.importStockItems")}
              </Button>
              {importComplete && (
                <Button
                  variant="outline"
                  onClick={() => {
                    setFile(null);
                    setPreviewData([]);
                    setErrors([]);
                    setImportComplete(false);
                  }}
                  data-testid="button-import-another"
                >
                  {t("import-stock-items.importAnotherFile")}
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function ValidationErrorsAlert({ errors }: { errors: ReturnType<typeof useNewItemsTabState>["errors"] }) {
  const { t, tNode } = useModuleTranslation(importStockItemsCatalog);
  return (
    <Alert variant="destructive">
      <AlertCircle className="h-4 w-4" />
      <AlertDescription>
        <div className="font-semibold mb-2">
          {t("import-stock-items.validationErrorsFound", { count: errors.length })}
        </div>
        <ul className="list-disc list-inside space-y-1">
          {errors.slice(0, 10).map((e, i) => (
            <li key={i} className="text-sm">
              {tNode("import-stock-items.row", { row: e.row, field: e.field, message: e.message })}
            </li>
          ))}
          {errors.length > 10 && (
            <li className="text-sm">{tNode("import-stock-items.andMore", { value: errors.length - 10 })}</li>
          )}
        </ul>
      </AlertDescription>
    </Alert>
  );
}

function NewItemsTableHead() {
  const { t } = useModuleTranslation(importStockItemsCatalog);
  return (
    <thead className="sticky top-0 z-30 bg-muted">
      <tr className="border-b">
        <th className="text-start p-2 text-sm font-medium">{t("import-stock-items.code")}</th>
        <th className="text-start p-2 text-sm font-medium">{t("import-stock-items.name")}</th>
        <th className="text-start p-2 text-sm font-medium">{t("import-stock-items.unit")}</th>
        <th className="text-start p-2 text-sm font-medium">{t("import-stock-items.stockGroup")}</th>
      </tr>
    </thead>
  );
}
