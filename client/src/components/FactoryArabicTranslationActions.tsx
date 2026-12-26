import { DataTable } from "@/components/ui/data-table";
import { FileSpreadsheet, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ExportButton } from "@/components/export/ReportExportMenu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  useFactoryArabicTranslationActionsState,
  type FactoryArabicImportMode,
  type TranslationPreviewRow,
} from "./useFactoryArabicTranslationActionsState";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { productNamesCatalog, productNamesText, ProductNamesMessage } from "@/i18n/catalog/product-names";
export type { FactoryArabicImportMode } from "./useFactoryArabicTranslationActionsState";

interface FactoryArabicTranslationActionsProps {
  className?: string;
}

function CodeList({ label, values }: { label: string; values: string[] }) {
  const { t } = useModuleTranslation(productNamesCatalog);
  if (values.length === 0) return null;
  const displayed = values.slice(0, 20);
  return (
    <div className="rounded-md border border-destructive/30 bg-destructive/5 p-2">
      <p className="font-medium text-destructive">
        {label} ({values.length})
      </p>
      <p className="mt-1 wrap-break-word font-mono text-xs">
        {displayed.join(", ")}
        {values.length > displayed.length
          ? ` ${t("product-names.more", { value: String(values.length - displayed.length) })}`
          : ""}
      </p>
    </div>
  );
}

export function FactoryArabicTranslationActions({ className }: FactoryArabicTranslationActionsProps) {
  const { t, tNode } = useModuleTranslation(productNamesCatalog);
  const {
    toast,
    inputRef,
    setOpen,
    open,
    setFile,
    file,
    mode,
    setMode,
    preview,
    setPreview,
    exporting,
    recordChanges,
    canImport,
    canExport,
    resetSelection,
    previewMutation,
    applyMutation,
    exportTemplate,
    downloadErrors,
  } = useFactoryArabicTranslationActionsState();

  if (hasFileActions(canImport, canExport)) return null;

  const rejectedRows = preview?.rows.filter((row) => !["update", "unchanged"].includes(row.status));

  const renderButton = () => (
    <Button
      disabled={!preview || preview.blocked || applyMutation.isPending || previewMutation.isPending}
      onClick={() => applyMutation.mutate()}
      data-testid="button-apply-arabic-import"
    >
      {applyMutation.isPending ? t("product-names.applying") : t("product-names.applyArabic")}
    </Button>
  );
  return (
    <>
      <div className={`flex flex-wrap gap-2 ${actionClass(className)}`} data-testid="factory-arabic-actions">
        {renderExport(canExport, exportTemplate, exporting)}
        {canImport && recordChanges.allowed && (
          <Button variant="outline" size="sm" onClick={() => setOpen(true)} data-testid="button-import-arabic-names">
            <Upload className="me-2 h-4 w-4" /> {t("product-names.importArabicNames")}
          </Button>
        )}
      </div>

      <Dialog
        open={open}
        onOpenChange={(nextOpen) => {
          setOpen(nextOpen);
          if (!nextOpen && !applyMutation.isPending) resetSelection();
        }}
      >
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <ImportDialogHeader />

          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="factory-arabic-workbook">{t("product-names.arabicTranslationWorkbook")}</Label>
              <input
                ref={inputRef}
                id="factory-arabic-workbook"
                type="file"
                accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                data-testid="input-arabic-translation-workbook"
                onChange={(event) => {
                  const selected = event.target.files?.[0] || null;
                  if (selected && !selected.name.toLowerCase().endsWith(".xlsx")) {
                    toast({
                      title: t("product-names.unsupportedFile"),
                      description: t("product-names.chooseXlsxTemplate"),
                      variant: "destructive",
                    });
                    event.target.value = "";
                    setFile(null);
                    setPreview(null);
                    return;
                  }
                  setFile(selected);
                  setPreview(null);
                }}
              />
              {fileClass(file)}
            </div>

            <div className="space-y-2">
              <Label>{t("product-names.updateMode")}</Label>
              <Select
                value={mode}
                onValueChange={(value) => {
                  setMode(value as FactoryArabicImportMode);
                  setPreview(null);
                }}
              >
                <SelectTrigger aria-label={t("product-names.updateMode")} data-testid="select-arabic-import-mode">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="fill-missing">{t("product-names.fillMissingArabic")}</SelectItem>
                  <SelectItem value="replace-existing">{t("product-names.replaceExisting")}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {preview && (
              <div className="space-y-3 rounded-md border p-4 text-sm" data-testid="arabic-import-preview">
                <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                  <span>{tNode("product-names.totalRows", { totalRows: preview.totalRows })}</span>
                  <span>{tNode("product-names.matchedProducts", { matchedProducts: preview.matchedProducts })}</span>
                  <span>{tNode("product-names.rowsApply", { rowsToApply: preview.rowsToApply })}</span>
                  <span>{tNode("product-names.unchangedRows", { unchangedRows: preview.unchangedRows })}</span>
                  <span>{tNode("product-names.productsUpdate", { productsToUpdate: preview.productsToUpdate })}</span>
                  <span>
                    {tNode("product-names.categoriesUpdate", { categoriesToUpdate: preview.categoriesToUpdate })}
                  </span>
                  <span>{tNode("product-names.unknownCodes", { count: preview.unknownArticleCodes.length })}</span>
                  <span>
                    {tNode("product-names.invalidRows", {
                      blankOrInvalidArabicNames: preview.blankOrInvalidArabicNames,
                    })}
                  </span>
                </div>

                <CodeList label={t("product-names.unknownArticleCodes")} values={preview.unknownArticleCodes} />
                <CodeList label={t("product-names.duplicateArticle")} values={preview.duplicateArticleCodes} />
                <CodeList label={t("product-names.ambiguousArticle")} values={preview.ambiguousArticleCodes} />

                {preview.categoryConflicts > 0 && (
                  <p className="rounded-md border border-destructive/30 bg-destructive/5 p-2 font-medium text-destructive">
                    {tNode("product-names.categories", {
                      count: Number(preview.categoryConflicts),
                      categoryConflicts: preview.categoryConflicts,
                    })}
                  </p>
                )}

                {preview.blocked && (
                  <p className="font-medium text-destructive">{t("product-names.applyBlockedUntil")}</p>
                )}

                {rejectedRows && rejectedRows.length > 0 && (
                  <div className="max-h-44 overflow-auto rounded-md border">
                    <RejectedRowsTable rows={rejectedRows} />
                  </div>
                )}
              </div>
            )}
          </div>

          <DialogFooter className="flex-wrap gap-2">
            {canExport && rejectedRows && rejectedRows.length > 0 && (
              <Button variant="outline" onClick={voidAsync(downloadErrors)}>
                <FileSpreadsheet className="me-2 h-4 w-4" /> {t("product-names.downloadError")}
              </Button>
            )}
            <Button
              variant="outline"
              disabled={!file || previewMutation.isPending || applyMutation.isPending}
              onClick={() => previewMutation.mutate()}
              data-testid="button-preview-arabic-import"
            >
              {previewMutation.isPending ? t("product-names.previewing") : t("product-names.preview")}
            </Button>
            {renderButton()}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
function renderExport(canExport: boolean, exportTemplate: () => Promise<void>, exporting: boolean) {
  return (
    canExport && (
      <ExportButton
        kind="excel"
        label={productNamesText("product-names.exportExcelArabic")}
        size="sm"
        onClick={voidAsync(exportTemplate)}
        busy={exporting}
        data-testid="button-export-arabic-template"
      />
    )
  );
}

function fileClass(file: File | null) {
  return (
    file && (
      <p className="text-xs text-muted-foreground">
        <ProductNamesMessage k="product-names.selected" params={{ name: file.name }} />
      </p>
    )
  );
}

function actionClass(className: string | undefined) {
  return className || "";
}

function hasFileActions(canImport: boolean, canExport: boolean) {
  return !canImport && !canExport;
}

function ImportDialogHeader() {
  const { t } = useModuleTranslation(productNamesCatalog);
  return (
    <DialogHeader>
      <DialogTitle>{t("product-names.importArabicProduct")}</DialogTitle>
      <DialogDescription>{t("product-names.productsMatchedOnly")}</DialogDescription>
    </DialogHeader>
  );
}

function RejectedRowsTable({ rows }: { rows: TranslationPreviewRow[] }) {
  const { t } = useModuleTranslation(productNamesCatalog);
  return (
    <DataTable
      mobileLayout="scroll"
      rows={rows.slice(0, 50)}
      rowKey={(row) => `${row.rowNumber}-${row.articleCode}`}
      rowProps={() => ({ className: "border-b last:border-0" })}
      className={"w-full text-xs"}
      columns={[
        {
          id: "row",
          header: t("product-names.row"),
          className: "p-2",
          headerClassName: "p-2",
          cell: (row) => row.rowNumber,
        },
        {
          id: "articleCode",
          header: t("product-names.articleCode"),
          className: "p-2 font-mono",
          headerClassName: "p-2",
          cell: (row) => row.articleCode || "—",
        },
        {
          id: "status",
          header: t("product-names.status"),
          className: "p-2",
          headerClassName: "p-2",
          cell: (row) => row.status,
        },
        {
          id: "reason",
          header: t("product-names.reason"),
          className: "p-2",
          headerClassName: "p-2",
          cell: (row) => row.reasons.join("; "),
        },
      ]}
    />
  );
}
