/**
 * ImportProformaExcelDialog — extracted from FactoryProformas.tsx during the Phase 4 split.
 *
 * Props are the parent-scope bindings the block referenced; they were
 * discovered from compiler errors rather than guessed.
 */
import type { DataTableColumn } from "@/components/ui/data-table";
import type { useFactoryProformasModel } from "../../factoryproformas/useFactoryProformasModel";

type FactoryProformasModel = ReturnType<typeof useFactoryProformasModel>;
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DataTable } from "@/components/ui/data-table";

import { Download, Upload, AlertCircle } from "lucide-react";
import { DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import type { Customer } from "../../factoryproformas/types";
import { EXCEL_FILE_INPUT } from "@/pages/factory/shared/proformaA11y";
import { activationProps } from "@/lib/keyboardActivation";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog, FactorySalesMessage } from "@/i18n/catalog/factory-sales";
import { formatNumber } from "@/lib/format";
import { sumRows } from "@/lib/sumRows";

type ImportProformaExcelRow = {
  articleCode: string;
  productName: string;
  quantity: string;
  pricePerBale: string;
};

const IMPORT_PROFORMA_EXCEL_DIALOG_COLUMNS: DataTableColumn<ImportProformaExcelRow>[] = [
  {
    id: "articleCode",
    header: <FactorySalesMessage k="factory-sales.articleCode" />,
    className: "font-mono text-xs py-1.5",
    cell: (row) => row.articleCode,
  },
  {
    id: "productName",
    header: <FactorySalesMessage k="factory-sales.productName" />,
    className: "text-xs py-1.5",
    cell: (row) => row.productName,
  },
  {
    id: "qty",
    header: <FactorySalesMessage k="factory-sales.qty" />,
    numeric: true,
    className: "font-mono text-xs py-1.5",
    cell: (row) => row.quantity,
    total: (rows) => formatNumber(sumRows(rows, (row) => row.quantity)),
  },
  {
    id: "priceBale",
    header: <FactorySalesMessage k="factory-sales.priceBale2" />,
    numeric: true,
    className: "font-mono text-xs py-1.5",
    cell: (row) => (parseFloat(row.pricePerBale) > 0 ? parseFloat(row.pricePerBale).toFixed(2) : "—"),
  },
];

export function ImportProformaExcelDialog({
  bulkImportMutation,
  customerId,
  customers,
  downloadProformaTemplate,
  excelFileInputRef,
  excelImportErrors,
  excelImportLines,
  excelImportLoading,
  excelImportName,
  excelImportDestination,
  setExcelImportDestination,
  handleExcelFile,
  isExcelImportOpen,
  setExcelImportErrors,
  setExcelImportLines,
  setExcelImportName,
  setIsExcelImportOpen,
}: {
  bulkImportMutation: FactoryProformasModel["bulkImportMutation"];
  customerId: number | null;
  customers: Customer[];
  downloadProformaTemplate: () => Promise<void>;
  excelFileInputRef: React.RefObject<HTMLInputElement | null>;
  excelImportErrors: string[];
  excelImportLines: { articleCode: string; productName: string; quantity: string; pricePerBale: string }[];
  excelImportLoading: boolean;
  excelImportName: string;
  excelImportDestination: string;
  setExcelImportDestination: FactoryProformasModel["setExcelImportDestination"];
  handleExcelFile: (file: File) => Promise<void>;
  isExcelImportOpen: boolean;
  setExcelImportErrors: React.Dispatch<React.SetStateAction<string[]>>;
  setExcelImportLines: React.Dispatch<
    React.SetStateAction<{ articleCode: string; productName: string; quantity: string; pricePerBale: string }[]>
  >;
  setExcelImportName: React.Dispatch<React.SetStateAction<string>>;
  setIsExcelImportOpen: React.Dispatch<React.SetStateAction<boolean>>;
}) {
  const { t, tNode } = useModuleTranslation(factorySalesCatalog);
  return (
    <Dialog
      open={isExcelImportOpen}
      onOpenChange={(open) => {
        if (!open) {
          setIsExcelImportOpen(false);
          setExcelImportLines([]);
          setExcelImportErrors([]);
          if (excelFileInputRef.current) excelFileInputRef.current.value = "";
        }
      }}
    >
      <DialogContent className="max-w-2xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>{t("factory-sales.importProformaFromExcel")}</DialogTitle>
          <DialogDescription>
            {tNode("factory-sales.uploadAnExcelFile", {
              strong: <strong>{t("factory-sales.articleCode")}</strong>,
              strong2: <strong>{t("factory-sales.productName")}</strong>,
              strong3: <strong>{t("factory-sales.quantity")}</strong>,
              strong4: <strong>{t("factory-sales.pricePerBale2")}</strong>,
            })}
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto space-y-4 py-2 pe-1">
          {/* Customer info */}
          <div className="flex items-center gap-2 p-3 rounded-md bg-muted">
            <div>
              <p className="text-xs text-muted-foreground">{t("factory-sales.customer")}</p>
              <p className="text-sm font-medium">
                {customers.find((c: Customer) => c.id === customerId)?.legalName ?? "—"}
              </p>
            </div>
          </div>

          {/* Proforma name */}
          <div>
            <Label className="text-sm font-medium mb-1 block">{t("factory-sales.proformaName")}</Label>
            <Input
              placeholder={t("factory-sales.eGSummer2024")}
              value={excelImportName}
              onChange={(e) => setExcelImportName(e.target.value)}
              data-testid="input-excel-import-name"
            />
          </div>

          <div>
            <Label className="text-sm font-medium mb-1 block">
              {t("factory-sales.destination2")} <span className="text-destructive">*</span>
            </Label>
            <Input
              value={excelImportDestination}
              onChange={(e) => setExcelImportDestination(e.target.value)}
              placeholder={t("factory-sales.eGLShi")}
              list="excel-proforma-destinations"
              data-testid="input-excel-import-destination"
            />
            <datalist id="excel-proforma-destinations">
              <option value="L'SHI" />
              <option value="MALI" />
              <option value="KINSHASA" />
            </datalist>
          </div>
          {/* File upload */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <Label className="text-sm font-medium">{t("factory-sales.excelFileXlsx")}</Label>
              <button
                type="button"
                onClick={voidAsync(downloadProformaTemplate)}
                className="text-xs text-primary underline-offset-2 hover:underline flex items-center gap-1"
                data-testid="button-download-template"
              >
                <Download className="h-3 w-3" />
                {t("factory-sales.downloadTemplate")}
              </button>
            </div>
            <div
              className="border-2 border-dashed rounded-md p-6 text-center cursor-pointer hover-elevate transition-colors"
              {...activationProps(() => excelFileInputRef.current?.click())}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const file = e.dataTransfer.files[0];
                if (file) void handleExcelFile(file);
              }}
              data-testid="dropzone-excel-import"
            >
              <Upload className="h-8 w-8 mx-auto mb-2 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">
                {excelImportLoading ? t("factory-sales.readingFile") : t("factory-sales.clickOrDragDrop")}
              </p>
              <p className="text-xs text-muted-foreground mt-1">{t("factory-sales.supportsXlsxFormat")}</p>
            </div>
            <input
              ref={excelFileInputRef as React.RefObject<HTMLInputElement>}
              type="file"
              {...EXCEL_FILE_INPUT}
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleExcelFile(f);
                e.currentTarget.value = "";
              }}
              data-testid="input-file-excel"
            />
          </div>

          {/* Parse errors */}
          {excelImportErrors.length > 0 && (
            <div className="rounded-md border border-destructive/50 bg-destructive/5 p-3 space-y-1">
              <div className="flex items-center gap-2 mb-1">
                <AlertCircle className="h-4 w-4 text-destructive shrink-0" />
                <p className="text-sm font-medium text-destructive">
                  {excelImportLines.length > 0
                    ? t("factory-sales.someRowsWereSkipped")
                    : t("factory-sales.couldNotParseFile")}
                </p>
              </div>
              {excelImportErrors.map((err: React.ReactNode, i: React.Key | null | undefined) => (
                <p key={i} className="text-xs text-muted-foreground ps-6">
                  {err}
                </p>
              ))}
            </div>
          )}

          {/* Preview table */}
          {excelImportLines.length > 0 && (
            <div>
              <p className="text-sm font-medium mb-2">
                {tNode("factory-sales.previewRowsReadyTo", { count: excelImportLines.length })}
              </p>
              <div className="border rounded-md overflow-hidden">
                <div className="overflow-x-auto max-h-64 overflow-y-auto">
                  <DataTable
                    columns={IMPORT_PROFORMA_EXCEL_DIALOG_COLUMNS}
                    rows={excelImportLines}
                    rowKey={(_row, i) => i}
                    rowProps={(_row, i) => ({ "data-testid": `row-excel-preview-${i}` })}
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="pt-4 border-t">
          <Button
            variant="outline"
            onClick={() => {
              setIsExcelImportOpen(false);
              setExcelImportLines([]);
              setExcelImportErrors([]);
              if (excelFileInputRef.current) excelFileInputRef.current.value = "";
            }}
            data-testid="button-cancel-excel-import"
          >
            {t("factory-sales.cancel")}
          </Button>
          <Button
            onClick={() => {
              if (
                !customerId ||
                !excelImportName.trim() ||
                !excelImportDestination.trim() ||
                excelImportLines.length === 0
              )
                return;
              bulkImportMutation.mutate({
                customerId,
                name: excelImportName.trim(),
                destination: excelImportDestination.trim(),
                isActive: false,
                lines: excelImportLines,
              });
            }}
            disabled={
              !excelImportName.trim() ||
              !excelImportDestination.trim() ||
              excelImportLines.length === 0 ||
              bulkImportMutation.isPending
            }
            data-testid="button-confirm-excel-import"
          >
            {bulkImportMutation.isPending
              ? t("factory-sales.creating2")
              : t("factory-sales.createProformaLines", { count: String(excelImportLines.length) })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
