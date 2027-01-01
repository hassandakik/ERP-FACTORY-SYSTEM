/**
 * Validation-error list and parsed-file preview table for the POS Import page.
 *
 * Split out of POSImport.tsx unchanged: the error card still carries the ref
 * the validate mutation scrolls to, and the preview still shows rates in the
 * selected sale currency with the USD conversion note.
 */
import { DataTable } from "@/components/ui/data-table";
import { AlertTriangle, CheckCircle, XCircle } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatUsd, formatMoneyDisplay } from "@/lib/moneyDisplay";
import { formatNumber } from "@/lib/format";
import type { PosImportItem, PosImportPreview } from "./types";
import type { PosImportModel } from "./usePosImportModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";
import { sumRows } from "@/lib/sumRows";

export function PosImportValidationErrors({ model }: { model: PosImportModel }) {
  const { t } = useModuleTranslation(posCatalog);

  const { validationResult } = model;
  if (!validationResult?.errors || validationResult.errors.length === 0) return null;
  return (
    <Card className="border-destructive" ref={model.errorsRef}>
      <CardHeader className="pb-3">
        <CardTitle className="text-destructive flex items-center gap-2">
          <XCircle className="h-5 w-5" />
          {t("pos.posImportResults.validationErrors")}
          <span className="ms-auto text-sm font-normal bg-destructive text-destructive-foreground rounded-full px-2 py-0.5">
            {t("pos.importErrorCount", { count: validationResult.errors.length })}
          </span>
        </CardTitle>
        <p className="text-sm text-muted-foreground">{t("pos.posImportResults.fixTheseBarcodesOrRemoveThe")}</p>
      </CardHeader>
      <CardContent>
        <ul className="max-h-72 overflow-y-auto space-y-1.5 pe-1">
          {validationResult.errors.map((error: string, index: number) => (
            <li
              key={index}
              className="flex items-start gap-2 text-sm text-destructive bg-destructive/5 rounded-sm px-2 py-1"
            >
              <span className="font-mono text-xs text-muted-foreground shrink-0 mt-0.5 w-6 text-end">{index + 1}.</span>
              {error}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function RowStatus({ validation }: { validation: PosImportItem | undefined }) {
  const { t } = useModuleTranslation(posCatalog);

  if (!validation)
    return <span className="text-sm text-muted-foreground">{t("pos.posImportResults.notValidated")}</span>;
  if (validation.error) {
    return (
      <div className="flex items-center gap-1 text-destructive">
        <XCircle className="h-4 w-4" />
        <span className="text-sm">{validation.error}</span>
      </div>
    );
  }
  if (validation.warning) {
    return (
      <div className="flex items-center gap-1 text-warning-soft-foreground">
        <AlertTriangle className="h-4 w-4" />
        <span className="text-sm">{validation.warning}</span>
      </div>
    );
  }
  // The validate endpoint already returns stock after this imported sale line,
  // scoped to the selected location. Only show it for successful validations.
  const remaining = validation.remainingStock;
  const hasRemainingStock = typeof remaining === "number" && Number.isFinite(remaining);

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
      <span className="inline-flex items-center gap-1 text-success-soft-foreground">
        <CheckCircle className="h-4 w-4" />
        <span className="text-sm font-medium">OK</span>
      </span>
      {hasRemainingStock && (
        <span className="text-sm text-muted-foreground" data-testid="pos-import-remaining-stock">
          — {formatNumber(remaining, { maximumFractionDigits: 6 })}
          {validation.stockItemUom ? ` ${validation.stockItemUom}` : ""} {t("pos.posImportResults.remaining")}
        </span>
      )}
    </div>
  );
}

export function PosImportPreview({ model }: { model: PosImportModel }) {
  const { tNode } = useModuleTranslation(posCatalog);

  const { preview, validationResult, saleCurrency, exchangeRate } = model;
  if (!preview) return null;
  const checked = (index: number) => validationResult?.validatedItems?.[index];
  return (
    <Card>
      <CardHeader>
        <CardTitle>{tNode("pos.posImportResults.previewItems", { count: preview.items.length })}</CardTitle>
        <CardDescription>
          {tNode("pos.posImportResults.totalSalesValue", {
            totalValue: importAmount(preview.totalValue, saleCurrency),
          })}
          {saleCurrency === "CFA" && exchangeRate && (
            <span className="ms-2 text-muted-foreground">
              {tNode("pos.posImportResults.usdAfterConversion", {
                value: formatUsd(preview.totalValue / exchangeRate, 0, 2),
              })}
            </span>
          )}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="rounded-md border">
          <ImportPreviewTable preview={preview} checked={checked} saleCurrency={saleCurrency} />
        </div>
      </CardContent>
    </Card>
  );
}

/** A price from the file, in CFA or in US dollars, with cents only when it has them. */
const importAmount = (amount: number, saleCurrency: string) =>
  formatMoneyDisplay(amount || 0, {
    currency: saleCurrency === "CFA" ? "CFA" : "USD",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });

function ImportPreviewTable({
  preview,
  checked,
  saleCurrency,
}: {
  preview: PosImportPreview;
  checked: (index: number) => PosImportItem | undefined;
  saleCurrency: string;
}) {
  const { t, tNode } = useModuleTranslation(posCatalog);
  return (
    <DataTable
      rows={preview.items}
      rowKey={(_, index) => index}
      rowProps={(_, index) => ({ className: checked(index)?.error ? "bg-destructive/10" : "" })}
      columns={[
        {
          id: "barcode",
          header: t("pos.posImportResults.barcode"),
          className: "font-mono",
          cell: (item) => item.barcode,
        },
        {
          id: "itemName",
          header: t("pos.posImportResults.itemName"),
          cell: (_, index) =>
            checked(index)?.stockItemName || (
              <span className="text-muted-foreground italic">{t("pos.posImportResults.unknown")}</span>
            ),
        },
        {
          id: "quantity",
          header: t("pos.posImportResults.quantity"),
          align: "end",
          cell: (item) => item.quantity,
          total: (rows) => formatNumber(sumRows(rows, (item) => item.quantity)),
        },
        {
          id: "rate",
          header: tNode("pos.posImportResults.rate", { saleCurrency }),
          align: "end",
          cell: (item) => importAmount(Number(item.rate), saleCurrency),
        },
        {
          id: "total",
          header: tNode("pos.posImportResults.total", { saleCurrency }),
          align: "end",
          className: "font-medium",
          cell: (item) => importAmount(Number(item.quantity) * Number(item.rate), saleCurrency),
          total: (rows) =>
            importAmount(
              sumRows(rows, (item) => Number(item.quantity) * Number(item.rate)),
              saleCurrency
            ),
        },
        {
          id: "status",
          header: t("pos.posImportResults.status"),
          cell: (_, index) => <RowStatus validation={checked(index)} />,
        },
      ]}
    />
  );
}
