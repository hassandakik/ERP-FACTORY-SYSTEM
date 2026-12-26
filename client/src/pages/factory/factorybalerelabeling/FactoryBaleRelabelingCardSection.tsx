// Extracted from ./FactoryBaleRelabeling.tsx to keep that module under the source-size cap.
import { AlertCircle, CheckCircle, FileSpreadsheet, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";

import { downloadExcelTemplate } from "./utils";
import { useFactoryBaleRelabelingState2 } from "./useFactoryBaleRelabelingState2";
import { RELABEL_FILE_INPUT } from "./relabelingA11y";
import { activationProps } from "@/lib/keyboardActivation";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

export function FactoryBaleRelabelingCardSection({
  fileName,
  fileRef,
  handleFileSelect,
  parseError,
  parsedRows,
  validateMutation,
}: Pick<
  ReturnType<typeof useFactoryBaleRelabelingState2>,
  "fileName" | "fileRef" | "handleFileSelect" | "parseError" | "parsedRows" | "validateMutation"
>) {
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
  return (
    <Card>
      <UploadExcelFileCardHeader />
      <CardContent className="space-y-4">
        <p className="wrap-break-word text-sm text-muted-foreground">
          {tNode("factory-stock.uploadAOrFileWith", {
            xlsx: <code>.xlsx</code>,
            xls: <code>.xls</code>,
            csv: <code>.csv</code>,
            columns: (
              <>
                {" "}
                <code>current_reference_code</code>, <code>reference_code</code>, <code>barcode</code>,{" "}
                <code>ref</code>{" "}
              </>
            ),
          })}
        </p>

        {/* Template hint */}
        <div className="flex items-start gap-2 rounded-md bg-muted/50 border p-3 text-sm text-muted-foreground">
          <FileSpreadsheet className="h-4 w-4 mt-0.5 shrink-0 text-primary" />
          <span className="min-w-0 wrap-break-word">
            {tNode("factory-stock.notSureOfThe", {
              strong: <strong>{t("factory-stock.downloadTemplate")}</strong>,
              code: <code>current_reference_code</code>,
            })}
          </span>
        </div>

        <div
          className="cursor-pointer rounded-md border-2 border-dashed p-5 text-center hover-elevate sm:p-8"
          {...activationProps(() => fileRef.current?.click())}
          data-testid="drop-zone-upload"
        >
          <Upload className="h-8 w-8 mx-auto mb-2 text-muted-foreground" />
          <p className="break-all text-sm font-medium">{fileName || t("factory-stock.clickToSelectA")}</p>
          {fileName && (
            <p className="text-xs text-muted-foreground mt-1">
              {tNode("factory-stock.rowSParsed", { count: parsedRows.length })}
            </p>
          )}
        </div>
        <input
          ref={fileRef}
          type="file"
          className="hidden"
          onChange={voidAsync(handleFileSelect)}
          {...RELABEL_FILE_INPUT}
        />

        {parseError && (
          <div className="flex items-start gap-2 rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
            <span className="min-w-0 wrap-break-word">{parseError}</span>
          </div>
        )}

        {parsedRows.length > 0 && (
          <div className="space-y-3">
            <div className="flex items-start gap-2 text-sm text-muted-foreground sm:items-center">
              <CheckCircle className="mt-0.5 h-4 w-4 shrink-0 text-success-soft-foreground sm:mt-0" />
              <span>{tNode("factory-stock.referenceCodeSFound", { count: parsedRows.length })}</span>
            </div>
            <ParsedRowsPreviewTable parsedRows={parsedRows} />
            <Button
              onClick={() => validateMutation.mutate(parsedRows)}
              disabled={validateMutation.isPending}
              className="w-full sm:w-auto"
              data-testid="button-validate"
            >
              {validateMutation.isPending ? t("factory-stock.validating") : t("factory-stock.validateReferences")}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function UploadExcelFileCardHeader() {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <CardHeader>
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-2">
        <CardTitle className="flex items-center gap-2">
          <Upload className="h-4 w-4" />
          {t("factory-stock.uploadExcelFile")}
        </CardTitle>
        <Button
          variant="outline"
          size="sm"
          onClick={voidAsync(downloadExcelTemplate)}
          className="w-full sm:w-auto"
          data-testid="button-download-template"
        >
          <FileSpreadsheet className="h-4 w-4 me-2" />
          {t("factory-stock.downloadTemplate")}
        </Button>
      </div>
    </CardHeader>
  );
}

type ParsedRowsPreviewTableProps = Pick<ReturnType<typeof useFactoryBaleRelabelingState2>, "parsedRows">;

function ParsedRowsPreviewTable({ parsedRows }: ParsedRowsPreviewTableProps) {
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
  return (
    <>
      <DataTable
        columns={[
          {
            id: "row",
            header: t("factory-stock.row"),
            headerClassName: "w-16",
            className: "text-muted-foreground text-xs",
            cell: (r) => r.rowNum,
          },
          {
            id: "currentReferenceCode",
            header: t("factory-stock.currentReferenceCode"),
            className: "font-mono text-sm",
            cell: (r) => r.currentRef,
          },
        ]}
        rows={parsedRows.slice(0, 20)}
        rowKey={(r) => r.rowNum}
        rowProps={(r) => ({ "data-testid": `row-preview-${r.rowNum}` })}
        maxHeight="12rem"
      />
      {parsedRows.length > 20 && (
        <p className="px-3 py-2 text-center text-xs text-muted-foreground">
          {tNode("factory-stock.moreRows", { value: parsedRows.length - 20 })}
        </p>
      )}
    </>
  );
}
