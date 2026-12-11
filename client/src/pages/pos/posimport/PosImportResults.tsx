/**
 * Validation-error list and parsed-file preview table for the POS Import page.
 *
 * Split out of POSImport.tsx unchanged: the error card still carries the ref
 * the validate mutation scrolls to, and the preview still shows rates in the
 * selected sale currency with the USD conversion note.
 */
import { AlertTriangle, CheckCircle, XCircle } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatNumber } from "@/lib/formatNumber";
import type { PosImportItem } from "./types";
import type { PosImportModel } from "./usePosImportModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

export function PosImportValidationErrors({ model }: { model: PosImportModel }) {
  const { t, tNode } = useModuleTranslation(posCatalog);

  const { validationResult } = model;
  if (!validationResult?.errors || validationResult.errors.length === 0) return null;
  return (
    <Card className="border-destructive" ref={model.errorsRef}>
      <CardHeader className="pb-3">
        <CardTitle className="text-destructive flex items-center gap-2">
          <XCircle className="h-5 w-5" />
          {t("pos.posImportResults.validationErrors")}
          <span className="ms-auto text-sm font-normal bg-destructive text-destructive-foreground rounded-full px-2 py-0.5">
            {tNode("pos.posImportResults.error", { count: validationResult.errors.length })}
            {validationResult.errors.length !== 1 ? "s" : ""}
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
          — {formatNumber(remaining, 6)}
          {validation.stockItemUom ? ` ${validation.stockItemUom}` : ""} {t("pos.posImportResults.remaining")}
        </span>
      )}
    </div>
  );
}

export function PosImportPreview({ model }: { model: PosImportModel }) {
  const { t, tNode } = useModuleTranslation(posCatalog);

  const { preview, validationResult, saleCurrency, exchangeRate } = model;
  if (!preview) return null;
  const prefix = saleCurrency === "CFA" ? "CFA " : "$";
  return (
    <Card>
      <CardHeader>
        <CardTitle>{tNode("pos.posImportResults.previewItems", { count: preview.items.length })}</CardTitle>
        <CardDescription>
          {tNode("pos.posImportResults.totalSalesValue", { prefix, totalValue: formatNumber(preview.totalValue) })}
          {saleCurrency === "CFA" && exchangeRate && (
            <span className="ms-2 text-muted-foreground">
              {tNode("pos.posImportResults.usdAfterConversion", {
                value: formatNumber(preview.totalValue / exchangeRate),
              })}
            </span>
          )}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="rounded-md border">
          <Table mobileLayout="cards">
            <TableHeader>
              <TableRow>
                <TableHead>{t("pos.posImportResults.barcode")}</TableHead>
                <TableHead>{t("pos.posImportResults.itemName")}</TableHead>
                <TableHead className="text-end">{t("pos.posImportResults.quantity")}</TableHead>
                <TableHead className="text-end">{tNode("pos.posImportResults.rate", { saleCurrency })}</TableHead>
                <TableHead className="text-end">{tNode("pos.posImportResults.total", { saleCurrency })}</TableHead>
                <TableHead>{t("pos.posImportResults.status")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {preview.items.map((item: PosImportItem, index: number) => {
                const validation = validationResult?.validatedItems?.[index];
                const hasError = validation?.error;

                return (
                  <TableRow key={index} className={hasError ? "bg-destructive/10" : ""}>
                    <TableCell className="font-mono">{item.barcode}</TableCell>
                    <TableCell>
                      {validation?.stockItemName || (
                        <span className="text-muted-foreground italic">{t("pos.posImportResults.unknown")}</span>
                      )}
                    </TableCell>
                    <TableCell className="text-end">{item.quantity}</TableCell>
                    <TableCell className="text-end">
                      {prefix}
                      {formatNumber(Number(item.rate))}
                    </TableCell>
                    <TableCell className="text-end font-medium">
                      {prefix}
                      {formatNumber(Number(item.quantity) * Number(item.rate))}
                    </TableCell>
                    <TableCell>
                      <RowStatus validation={validation} />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}
