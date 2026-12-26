// Extracted from ./FactoryBaleRelabeling.tsx to keep that module under the source-size cap.
import type { ValidationResult } from "@/pages/factory/factorybalerelabeling/types";
import type { DataTableColumn } from "@/components/ui/data-table";
import { AlertCircle, CheckCircle, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { DataTable } from "@/components/ui/data-table";

import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { A4DesignColor } from "@/lib/labelHtml";
import { NO_LABEL_BRANDING } from "@/lib/labelPrintBranding";
import { useFactoryBaleRelabelingState2 } from "./useFactoryBaleRelabelingState2";
import { DESIGN_COLOR_TRIGGER } from "./relabelingA11y";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog, FactoryStockMessage } from "@/i18n/catalog/factory-stock";

const BALE_RELABELING_SECTION_COLUMNS: DataTableColumn<ValidationResult>[] = [
  {
    id: "currentReference",
    header: <FactoryStockMessage k="factory-stock.currentReference" />,
    className: "font-mono text-sm",
    cell: (r) => r.currentRef,
  },
  {
    id: "product",
    header: <FactoryStockMessage k="factory-stock.product" />,
    className: "text-sm",
    cell: (r) => r.productName || <span className="text-muted-foreground">—</span>,
  },
  {
    id: "weightKg",
    header: <FactoryStockMessage k="factory-stock.weightKg" />,
    className: "text-sm",
    cell: (r) => (r.weightKg ? parseFloat(r.weightKg).toFixed(1) : "—"),
  },
  {
    id: "stockStatus",
    header: <FactoryStockMessage k="factory-stock.stockStatus" />,
    cell: (r) => {
      return r.status ? (
        <Badge variant={r.status === "IN_STOCK" ? "secondary" : "outline"} className="text-xs">
          {r.status}
        </Badge>
      ) : (
        "—"
      );
    },
  },
  {
    id: "valid",
    header: <FactoryStockMessage k="factory-stock.valid" />,
    cell: (r) => {
      return r.valid ? (
        <CheckCircle className="h-4 w-4 text-success-soft-foreground" />
      ) : (
        <div className="flex items-center gap-1 text-destructive text-xs">
          <AlertCircle className="h-3.5 w-3.5" />
          {r.error}
        </div>
      );
    },
  },
];

export function FactoryBaleRelabelingSection({
  applyMutation,
  colors,
  designColor,
  fileName,
  handleReset,
  invalidRows,
  printFormats,
  setDesignColor,
  toggleFormat,
  validRows,
  validationResults,
}: Pick<
  ReturnType<typeof useFactoryBaleRelabelingState2>,
  | "applyMutation"
  | "colors"
  | "designColor"
  | "fileName"
  | "handleReset"
  | "invalidRows"
  | "printFormats"
  | "setDesignColor"
  | "toggleFormat"
  | "validRows"
  | "validationResults"
>) {
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
  return (
    <div className="space-y-4">
      {/* Summary */}
      <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 sm:grid-cols-4">
        {[
          { label: t("factory-stock.totalRows"), value: validationResults.length, color: "" },
          { label: t("factory-stock.valid"), value: validRows.length, color: "text-success-soft-foreground" },
          {
            label: t("factory-stock.invalid"),
            value: invalidRows.length,
            color: invalidRows.length > 0 ? "text-destructive" : "",
          },
          { label: t("factory-stock.file"), value: fileName, color: "text-muted-foreground" },
        ].map(({ label, value, color }) => (
          <Card key={label}>
            <CardContent className="pt-4 pb-3">
              <p className="text-xs text-muted-foreground">{label}</p>
              <p className={`truncate text-lg font-bold ${color}`} title={String(value)}>
                {value}
              </p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Validation table */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("factory-stock.validationResults")}</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="max-h-80 overflow-auto">
            <DataTable
              columns={BALE_RELABELING_SECTION_COLUMNS}
              rows={validationResults}
              rowKey={(_r, i) => i}
              rowProps={(r, i) => ({
                className: r.valid ? "" : "bg-destructive/5",
                "data-testid": `row-validation-${i}`,
              })}
            />
          </div>
        </CardContent>
      </Card>

      {/* Print format */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Printer className="h-4 w-4" />
            {t("factory-stock.labelFormat")}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <Label className="text-sm font-medium mb-2 block">{t("factory-stock.printFormatsSelectOne")}</Label>
            <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 sm:flex sm:flex-wrap sm:gap-4">
              {(["A4", "A5", "STICKER"] as const).map((fmt) => (
                <label
                  key={fmt}
                  className="flex cursor-pointer select-none items-center gap-2"
                  data-testid={`checkbox-format-${fmt}`}
                >
                  <Checkbox checked={printFormats.has(fmt)} onCheckedChange={() => toggleFormat(fmt)} />
                  <span className="text-sm font-medium">
                    {fmt === "A4"
                      ? t("factory-stock.a4FullPage")
                      : fmt === "A5"
                        ? t("factory-stock.a5HalfPage")
                        : t("factory-stock.sticker32")}
                  </span>
                </label>
              ))}
            </div>
            {printFormats.size > 1 && (
              <p className="text-xs text-muted-foreground mt-2">
                {tNode("factory-stock.formatsSelectedEachWill", { size: printFormats.size })}
              </p>
            )}
          </div>
          {printFormats.size > 0 && (
            <div className="space-y-1.5">
              <Label>{t("factory-stock.labelDesignAllSelected")}</Label>
              <Select
                value={designColor}
                onValueChange={(v) => setDesignColor(v as A4DesignColor)}
                data-testid="select-design-color"
              >
                <SelectTrigger {...DESIGN_COLOR_TRIGGER}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_LABEL_BRANDING}>{t("factory-stock.noBranding2")}</SelectItem>
                  {colors.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      <div className="flex items-center gap-2">
                        <div className="h-3 w-3 rounded-full border" style={{ backgroundColor: opt.color }} />
                        {opt.label}
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </CardContent>
      </Card>

      {validRows.length === 0 && (
        <div className="flex items-start gap-2 rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive sm:items-center">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 sm:mt-0" />
          {t("factory-stock.noValidRowsFound")}
        </div>
      )}

      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <Button
          onClick={() => applyMutation.mutate()}
          disabled={validRows.length === 0 || applyMutation.isPending}
          className="w-full sm:w-auto"
          data-testid="button-apply"
        >
          {applyMutation.isPending
            ? t("factory-stock.applying")
            : t("factory-stock.generateNewCodesApply", { count: String(validRows.length) })}
        </Button>
        <Button variant="outline" onClick={handleReset} className="w-full sm:w-auto" data-testid="button-cancel">
          {t("factory-stock.cancel")}
        </Button>
      </div>
    </div>
  );
}
