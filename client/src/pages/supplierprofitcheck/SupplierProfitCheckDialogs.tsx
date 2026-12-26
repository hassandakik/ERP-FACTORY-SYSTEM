import { DataTable } from "@/components/ui/data-table";
import { AlertTriangle, Loader2, Package, Save, Upload } from "lucide-react";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "./components/StatusBadge";
import { AddItemDialogForm, Field, type ProfitModel } from "./AddItemDialogForm";
import { cn } from "@/lib/utils";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { supplierprofitcheckCatalog } from "@/i18n/catalog/supplierprofitcheck";

export function SupplierProfitCheckDialogs({ model }: { model: ProfitModel }) {
  return (
    <>
      <AddItemDialogForm model={model} />
      <ImportDialog model={model} />
      <ConfirmProformaDialog model={model} />
    </>
  );
}

/** Which columns the file may have. */
function ExpectedFormat() {
  const { t } = useModuleTranslation(supplierprofitcheckCatalog);
  return (
    <div className="rounded-lg border bg-muted/30 p-3 text-sm text-muted-foreground space-y-1">
      <p className="font-medium text-foreground">{t("supplierprofitcheck.expectedExcelFormat")}</p>
      <p>{t("supplierprofitcheck.row1HeadersSupported")}</p>
      <ul className="list-disc list-inside space-y-0.5 ms-1">
        <li>
          <strong>{t("supplierprofitcheck.code")}</strong> {t("supplierprofitcheck.requiredItemCodeFrom")}
        </li>
        <li>
          <strong>{t("supplierprofitcheck.costDubaiPoPrice")}</strong>{" "}
          {t("supplierprofitcheck.optionalOverridesCostPrice")}
        </li>
        <li>
          <strong>{t("supplierprofitcheck.sellAvgPrice")}</strong>{" "}
          {t("supplierprofitcheck.optionalOverridesSellingPrice")}
        </li>
        <li>
          <strong>{t("supplierprofitcheck.qtyQuantity")}</strong> {t("supplierprofitcheck.optionalPreFillsOrder")}
        </li>
      </ul>
    </div>
  );
}

function ImportDialog({ model }: { model: ProfitModel }) {
  const { t, tNode } = useModuleTranslation(supplierprofitcheckCatalog);
  return (
    <Dialog
      open={model.showImportDialog}
      onOpenChange={(open) => {
        if (!open) {
          model.setShowImportDialog(false);
          model.setImportPreview(null);
        }
      }}
    >
      <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Upload className="w-5 h-5" /> {t("supplierprofitcheck.importItemsFromExcel")}
          </DialogTitle>
        </DialogHeader>
        <div className="flex-1 overflow-y-auto space-y-4">
          <ExpectedFormat />
          {model.importParsed.length > 0 && (
            <div className="text-sm text-muted-foreground">
              {tNode("supplierprofitcheck.parsedCodeSFrom", {
                count: <strong className="text-foreground">{model.importParsed.length}</strong>,
              })}
            </div>
          )}
          {model.importLoading && (
            <div className="flex items-center justify-center py-8 gap-2 text-muted-foreground">
              <Loader2 className="w-5 h-5 animate-spin" />
              {t("supplierprofitcheck.lookingUpItems")}
            </div>
          )}
          {model.importPreview && !model.importLoading && <ImportPreview model={model} />}
        </div>
        <DialogFooter className="gap-2 border-t pt-4">
          <Button
            variant="outline"
            onClick={() => {
              model.setShowImportDialog(false);
              model.setImportPreview(null);
            }}
          >
            {t("supplierprofitcheck.cancel")}
          </Button>
          <Button
            onClick={model.handleConfirmImport}
            disabled={!model.importPreview || model.importPreview.rows.length === 0 || model.importLoading}
            data-testid="button-confirm-import"
          >
            <Upload className="w-4 h-4 me-2" />
            {tNode("supplierprofitcheck.addItemSTo", { count: model.importPreview?.rows.length ?? 0 })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function profitTone(profit: number | null) {
  if (profit == null || profit === 0) return "text-muted-foreground";
  return profit > 0 ? "text-success-soft-foreground" : "text-destructive-soft-foreground";
}

/** No code of the file is an item. */
function NoCodeFound() {
  const { t } = useModuleTranslation(supplierprofitcheckCatalog);
  return (
    <div className="text-center py-8 text-muted-foreground text-sm">
      <Package className="w-8 h-8 mx-auto mb-2 opacity-30" />
      {t("supplierprofitcheck.noneOfTheCodes")}
    </div>
  );
}

/** Codes of the file that no item has. */
function UnknownCodes({ preview }: { preview: NonNullable<ProfitModel["importPreview"]> }) {
  const { tNode } = useModuleTranslation(supplierprofitcheckCatalog);
  return (
    <div className="rounded-lg border border-warning-soft-border bg-warning-soft p-3">
      <p className="text-sm font-medium text-warning-soft-foreground mb-1">
        {tNode("supplierprofitcheck.codeSNotFound", { count: preview.notFound.length })}
      </p>
      <p className="text-xs text-muted-foreground font-mono">{preview.notFound.join(", ")}</p>
    </div>
  );
}

function ImportPreview({ model }: { model: ProfitModel }) {
  const { t } = useModuleTranslation(supplierprofitcheckCatalog);
  const formatDisplayUsd = useDisplayUsdFormatter();
  const preview = model.importPreview;
  if (!preview) return null;
  const importedPrices = (row: (typeof preview.rows)[number]) => {
    const parsed = model.importParsed.find((item) => item.code.toLowerCase() === row.code.toLowerCase());
    const costPrice = parsed?.costPrice ?? row.poPrice;
    const sellPrice = parsed?.sellPrice ?? row.avgSellingPrice;
    return { costPrice, sellPrice, profit: sellPrice != null && costPrice != null ? sellPrice - costPrice : null };
  };
  const priceText = (price: number | null | undefined) => (price != null ? formatDisplayUsd(price, 2) : "—");
  return (
    <div className="space-y-3">
      {preview.notFound.length > 0 && <UnknownCodes preview={preview} />}
      {preview.rows.length > 0 ? (
        <div className="rounded-lg border overflow-hidden">
          <div className="overflow-x-auto">
            <DataTable
              columns={[
                {
                  id: "code",
                  header: t("supplierprofitcheck.code"),
                  value: (row) => row.code,
                  className: "font-mono text-xs",
                },
                {
                  id: "name",
                  header: t("supplierprofitcheck.name"),
                  value: (row) => row.name,
                  className: "max-w-[200px] truncate text-xs",
                },
                {
                  id: "cost",
                  header: t("supplierprofitcheck.costPrice"),
                  numeric: true,
                  className: "text-xs",
                  cell: (row) => priceText(importedPrices(row).costPrice),
                },
                {
                  id: "sell",
                  header: t("supplierprofitcheck.avgSell"),
                  numeric: true,
                  className: "text-xs",
                  cell: (row) => priceText(importedPrices(row).sellPrice),
                },
                {
                  id: "profit",
                  header: t("supplierprofitcheck.profit"),
                  numeric: true,
                  className: (row) => cn("text-xs font-semibold", profitTone(importedPrices(row).profit)),
                  cell: (row) => {
                    const { profit } = importedPrices(row);
                    return profit != null ? `${profit < 0 ? "-" : ""}${formatDisplayUsd(Math.abs(profit), 2)}` : "—";
                  },
                },
                {
                  id: "status",
                  header: t("supplierprofitcheck.status"),
                  align: "center",
                  cell: (row) => <StatusBadge status={row.status} />,
                },
              ]}
              rows={preview.rows}
              rowKey={(row) => row.stockItemId}
            />
          </div>
        </div>
      ) : (
        <NoCodeFound />
      )}
    </div>
  );
}

/** Amounts to check before the proforma is made. */
function ProformaFigures({
  summary,
  formatDisplayUsd,
}: {
  summary: ProfitModel["summary"];
  formatDisplayUsd: (
    amount: number | string | null | undefined,
    minimumFractionDigits?: number,
    maximumFractionDigits?: number
  ) => string;
}) {
  const { t } = useModuleTranslation(supplierprofitcheckCatalog);
  return (
    <div className="grid grid-cols-2 gap-2">
      <Summary label={t("supplierprofitcheck.itemsSelected")} value={summary.selectedCount} />
      <Summary label={t("supplierprofitcheck.totalQuantity")} value={summary.totalQty.toLocaleString()} />
      <Summary
        label={t("supplierprofitcheck.totalLandingCost")}
        value={formatDisplayUsd(summary.totalLandingCost, 2)}
      />
      <Summary
        label={t("supplierprofitcheck.costProfit")}
        value={`${summary.totalCostProfit < 0 ? "-" : ""}${formatDisplayUsd(Math.abs(summary.totalCostProfit), 2)}`}
        danger={summary.totalCostProfit < 0}
      />
      <Summary
        label={t("supplierprofitcheck.losingItems")}
        value={summary.losingCount}
        danger={summary.losingCount > 0}
      />
      <Summary
        label={t("supplierprofitcheck.noPoPrice2")}
        value={summary.missingPoCount}
        danger={summary.missingPoCount > 0}
      />
    </div>
  );
}

function ConfirmProformaDialog({ model }: { model: ProfitModel }) {
  const { t, tNode } = useModuleTranslation(supplierprofitcheckCatalog);
  const formatDisplayUsd = useDisplayUsdFormatter();
  const summary = model.summary;
  return (
    <Dialog open={model.showConfirmModal} onOpenChange={model.setShowConfirmModal}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Save className="w-5 h-5" /> {t("supplierprofitcheck.confirmProformaCreation")}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <ProformaFigures summary={summary} formatDisplayUsd={formatDisplayUsd} />
          {summary.losingCount > 0 && (
            <div className="flex gap-2 items-start rounded-lg border border-destructive-soft-border bg-destructive-soft p-2.5 text-sm text-destructive-soft-foreground">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{tNode("supplierprofitcheck.itemSAreCost", { losingCount: summary.losingCount })}</span>
            </div>
          )}
          <div className="space-y-2">
            <Field label={t("supplierprofitcheck.proformaReference")}>
              <Input
                placeholder={t("supplierprofitcheck.autoGeneratedIfBlank")}
                value={model.proformaRef}
                onChange={(event) => model.setProformaRef(event.target.value)}
                data-testid="input-proforma-ref"
              />
            </Field>
            <Field label={t("supplierprofitcheck.notesOptional")}>
              <Input
                placeholder={t("supplierprofitcheck.anyNotes")}
                value={model.proformaNotes}
                onChange={(event) => model.setProformaNotes(event.target.value)}
                data-testid="input-proforma-notes"
              />
            </Field>
          </div>
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => model.setShowConfirmModal(false)} disabled={model.isSaving}>
            {t("supplierprofitcheck.cancel")}
          </Button>
          <Button
            onClick={voidAsync(model.handleSaveProforma)}
            disabled={model.isSaving}
            data-testid="button-confirm-save"
          >
            {model.isSaving ? <Loader2 className="w-4 h-4 me-2 animate-spin" /> : <Save className="w-4 h-4 me-2" />}
            {model.isSaving ? t("supplierprofitcheck.saving") : t("supplierprofitcheck.saveProforma")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Summary({ label, value, danger = false }: { label: string; value: string | number; danger?: boolean }) {
  return (
    <div className="rounded-lg border p-2.5 bg-muted/30">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`text-sm font-semibold ${danger ? "text-destructive-soft-foreground" : ""}`}>{value}</div>
    </div>
  );
}
