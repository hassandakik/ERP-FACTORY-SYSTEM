import { ImportPreview } from "./FactoryArabicImportPreview";
import { FileSpreadsheet, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  useFactoryArabicTranslationActionsState,
  type FactoryArabicImportMode,
} from "./useFactoryArabicTranslationActionsState";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { productNamesCatalog, productNamesText, ProductNamesMessage } from "@/i18n/catalog/product-names";
import { FormDialog } from "@/components/form-dialog/FormDialog";
export type { FactoryArabicImportMode } from "./useFactoryArabicTranslationActionsState";

interface FactoryArabicTranslationActionsProps {
  className?: string;
}

export function FactoryArabicTranslationActions({ className }: FactoryArabicTranslationActionsProps) {
  const { t } = useModuleTranslation(productNamesCatalog);
  const {
    form,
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

  const hasRejected = Boolean(rejectedRows && rejectedRows.length > 0);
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

      <FormDialog
        open={open}
        onOpenChange={(nextOpen) => {
          setOpen(nextOpen);
          if (!nextOpen && !applyMutation.isPending) resetSelection();
        }}
        contentClassName="max-h-[90vh] max-w-3xl overflow-y-auto"
        form={form}
        resetValues={() => form.getValues()}
        title={t("product-names.importArabicProduct")}
        description={t("product-names.productsMatchedOnly")}
        onSubmit={() => applyMutation.mutateAsync()}
        otherErrors="caller"
        confirmDiscard={false}
        submitKey="none"
        cancel={{ hidden: true }}
        submit={{
          label: t("product-names.applyArabic"),
          pendingLabel: t("product-names.applying"),
          disabled: !preview || preview.blocked || previewMutation.isPending,
          testId: "button-apply-arabic-import",
        }}
        pending={applyMutation.isPending}
        extraActions={
          <>
            {canExport && hasRejected && (
              <Button type="button" variant="outline" onClick={voidAsync(downloadErrors)}>
                <FileSpreadsheet className="me-2 h-4 w-4" /> {t("product-names.downloadError")}
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              disabled={!file || previewMutation.isPending || applyMutation.isPending}
              onClick={() => previewMutation.mutate()}
              data-testid="button-preview-arabic-import"
            >
              {previewMutation.isPending ? t("product-names.previewing") : t("product-names.preview")}
            </Button>
          </>
        }
      >
        <WorkbookField file={file} inputRef={inputRef} setFile={setFile} setPreview={setPreview} toast={toast} />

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

        <ImportPreview preview={preview} rejectedRows={rejectedRows} />
      </FormDialog>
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

/** The workbook to read; only the Excel template is taken. */
function WorkbookField({
  file,
  inputRef,
  setFile,
  setPreview,
  toast,
}: Pick<
  ReturnType<typeof useFactoryArabicTranslationActionsState>,
  "file" | "inputRef" | "setFile" | "setPreview" | "toast"
>) {
  const { t } = useModuleTranslation(productNamesCatalog);
  return (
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
  );
}
