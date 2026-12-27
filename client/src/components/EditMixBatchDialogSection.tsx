import { ErrorText } from "@/components/error-help/ErrorText";
// Extracted from ./EditMixBatchDialog.tsx to keep that module under the source-size cap.
import { formatNumber, formatQuantity } from "@/lib/format";
import { Layers, Package, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { useEditMixBatchDialogState } from "./useEditMixBatchDialogState";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import type { SupplierRawStock } from "./CreateMixBatchDialogTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { mixbatchesCatalog } from "@/i18n/catalog/mixbatches";

function hasSupplierId(stock: SupplierRawStock): stock is SupplierRawStock & { supplierId: number } {
  return stock.supplierId !== null;
}

export function EditMixBatchDialogSection({
  addSourceType,
  availableBatchesForSource,
  availableSuppliers,
  handleAddSource,
  handleSourceIdChange,
  historicalSourcesLocked,
  selectedSourceId,
  setAddSourceType,
  setSelectedSourceId,
  setWeightInput,
  weightInput,
}: Pick<
  ReturnType<typeof useEditMixBatchDialogState>,
  | "addSourceType"
  | "availableBatchesForSource"
  | "availableSuppliers"
  | "handleAddSource"
  | "handleSourceIdChange"
  | "historicalSourcesLocked"
  | "selectedSourceId"
  | "setAddSourceType"
  | "setSelectedSourceId"
  | "setWeightInput"
  | "weightInput"
>) {
  const { t } = useModuleTranslation(mixbatchesCatalog);
  const formatUsd = useDisplayUsdFormatter();
  return (
    <div className="space-y-3">
      <h3 className="font-medium">{t("mixbatches.sources")}</h3>
      {historicalSourcesLocked && (
        <p role="status" className="text-xs text-warning-soft-foreground" data-testid="mix-batch-completed-source-lock">
          {t("mixbatches.completedBatchSourceQuantities")}
        </p>
      )}
      <div className="flex gap-2 flex-wrap">
        <Button
          type="button"
          variant={addSourceType === "supplier" ? "default" : "outline"}
          size="sm"
          onClick={() => {
            setAddSourceType("supplier");
            setSelectedSourceId("");
            setWeightInput("");
          }}
          disabled={historicalSourcesLocked}
          data-testid="button-source-type-supplier"
        >
          <Package className="h-3 w-3 me-1" /> {t("mixbatches.supplierStock")}
        </Button>
        <Button
          type="button"
          variant={addSourceType === "batch" ? "default" : "outline"}
          size="sm"
          onClick={() => {
            setAddSourceType("batch");
            setSelectedSourceId("");
            setWeightInput("");
          }}
          disabled={historicalSourcesLocked}
          data-testid="button-source-type-batch"
        >
          <Layers className="h-3 w-3 me-1" /> {t("mixbatches.existingBatch")}
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-2 min-[480px]:grid-cols-3">
        {addSourceType === "supplier" ? (
          <Select value={selectedSourceId} disabled={historicalSourcesLocked} onValueChange={handleSourceIdChange}>
            <SelectTrigger aria-label={t("mixbatches.supplierSource")} data-testid="select-supplier-source">
              <SelectValue placeholder={t("mixbatches.selectSupplier")} />
            </SelectTrigger>
            <SupplierSourceOptions availableSuppliers={availableSuppliers} formatUsd={formatUsd} />
          </Select>
        ) : (
          <Select value={selectedSourceId} disabled={historicalSourcesLocked} onValueChange={handleSourceIdChange}>
            <SelectTrigger aria-label={t("mixbatches.existingBatch")} data-testid="select-batch-source">
              <SelectValue placeholder={t("mixbatches.selectBatch")} />
            </SelectTrigger>
            <SelectContent>
              {availableBatchesForSource?.map((b) => {
                const remaining = parseFloat(b.totalWeightKg) - parseFloat(b.usedKg);
                return (
                  <SelectItem key={b.id} value={b.id.toString()}>
                    {b.name || b.batchCode} (
                    {t("mixbatches.kgKg2", {
                      remaining: formatNumber(remaining),
                      costPerKg: formatUsd(parseFloat(b.costPerKg), 4),
                    })}
                    )
                  </SelectItem>
                );
              })}
              {(!availableBatchesForSource || availableBatchesForSource.length === 0) && (
                <SelectItem value="__none__" disabled>
                  {t("mixbatches.noActiveBatchesAvailable")}
                </SelectItem>
              )}
            </SelectContent>
          </Select>
        )}

        <NumericInput
          placeholder={t("mixbatches.weightKg")}
          value={weightInput}
          onChange={(e) => setWeightInput(e.target.value)}
          step="0.001"
          disabled={historicalSourcesLocked}
          data-testid="input-source-weight"
        />

        <Button
          type="button"
          onClick={handleAddSource}
          disabled={historicalSourcesLocked || !selectedSourceId || !weightInput || selectedSourceId === "__none__"}
          data-testid="button-add-source"
        >
          <Plus className="h-4 w-4 me-2" /> {t("mixbatches.add")}
        </Button>
      </div>
    </div>
  );
}

function SourceReviewWarnings({ warnings }: { warnings: readonly string[] }) {
  return (
    <>
      {warnings.map((warning, i) => (
        <ErrorText key={i} role="alert" className="text-xs text-destructive">
          {warning}
        </ErrorText>
      ))}
    </>
  );
}

export function EditMixBatchDialogMixSourceEditReview({
  setSourceEditReason,
  setSourceReview,
  sourceEditReason,
  sourceReview,
}: Pick<
  ReturnType<typeof useEditMixBatchDialogState>,
  "setSourceEditReason" | "setSourceReview" | "sourceEditReason" | "sourceReview"
>) {
  const { t, tNode } = useModuleTranslation(mixbatchesCatalog);
  const formatUsd = useDisplayUsdFormatter();
  return (
    <div className="space-y-3 rounded-md border border-border p-4" data-testid="mix-source-edit-review">
      <div>
        <p className="text-sm font-semibold">{t("mixbatches.reviewMaterialSourceChanges")}</p>
        <p className="text-xs text-muted-foreground">{t("mixbatches.anExplicitReviewIs")}</p>
      </div>
      <div className="space-y-1">
        <Label htmlFor="mix-source-edit-reason">{t("mixbatches.reasonForChangingRecorded")}</Label>
        <Textarea
          id="mix-source-edit-reason"
          value={sourceEditReason}
          onChange={(event) => {
            setSourceEditReason(event.target.value);
            setSourceReview(null);
          }}
          rows={2}
          placeholder={t("mixbatches.explainTheSourceOr")}
          data-testid="input-mix-source-edit-reason"
        />
      </div>
      {sourceReview && (
        <div className="space-y-2 rounded-md border bg-muted/30 p-3" data-testid="mix-source-review-result">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Badge variant={sourceReview.allowed ? "secondary" : "destructive"}>
              {sourceReview.allowed ? t("mixbatches.safeToApply") : t("mixbatches.correctionBlocked")}
            </Badge>
            <span>{t("mixbatches.serverVerifiedProposal")}</span>
          </div>
          <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            <div>
              <p className="text-xs text-muted-foreground">{t("mixbatches.savedKg")}</p>
              <p className="font-mono">{formatQuantity(Number(sourceReview.recordedWeightKg), 3)}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">{t("mixbatches.proposedKg")}</p>
              <p className="font-mono">{formatQuantity(Number(sourceReview.proposedWeightKg), 3)}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">{t("mixbatches.savedUsd")}</p>
              <p className="font-mono">{formatUsd(Number(sourceReview.recordedTotalCost), 0, 4)}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">{t("mixbatches.estimatedUsd")}</p>
              <p className="font-mono">
                {sourceReview.estimatedTotalCost == null
                  ? t("mixbatches.unavailable")
                  : formatUsd(Number(sourceReview.estimatedTotalCost), 0, 4)}
              </p>
            </div>
          </div>
          {sourceReview.estimatedDeltaUsd != null && (
            <p className="text-xs text-muted-foreground">
              {tNode("mixbatches.estimatedValuationDifferenceTh", {
                estimatedDeltaUsd: formatUsd(Number(sourceReview.estimatedDeltaUsd), 0, 4),
              })}
            </p>
          )}
          <SourceReviewWarnings warnings={sourceReview.warnings} />
        </div>
      )}
    </div>
  );
}

export function EditMixBatchDialogMixBatchRecordedValuation({
  currentSources,
  recordedBatchCost,
  savedSourceDifference,
}: Pick<
  ReturnType<typeof useEditMixBatchDialogState>,
  "currentSources" | "recordedBatchCost" | "savedSourceDifference"
>) {
  const { t, tNode } = useModuleTranslation(mixbatchesCatalog);
  const formatUsd = useDisplayUsdFormatter();
  return (
    <div className="rounded-md border border-border p-4 space-y-2" data-testid="mix-batch-recorded-valuation">
      <p className="text-sm font-semibold">{t("mixbatches.recordedHistoricalValuation")}</p>
      <p className="text-xs text-muted-foreground">{t("mixbatches.savedAtTheOriginal")}</p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div>
          <p className="text-xs text-muted-foreground">{t("mixbatches.recordedWeight")}</p>
          <p className="font-mono font-semibold">
            {tNode("mixbatches.kg4", { totalWeightKg: formatQuantity(recordedBatchCost.totalWeightKg, 3) })}
          </p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">{t("mixbatches.recordedTotalCost")}</p>
          <p className="font-mono font-semibold">{formatUsd(recordedBatchCost.totalCost, 0, 4)}</p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">{t("mixbatches.recordedBlendedCostKg2")}</p>
          <p className="font-mono font-semibold" data-testid="text-edit-recorded-blended-cost">
            {formatUsd(recordedBatchCost.costPerKg, 4)}
          </p>
        </div>
      </div>
      {currentSources && savedSourceDifference > 0.02 && (
        <ErrorText role="alert" className="text-xs text-destructive">
          {tNode("mixbatches.recordedSourceTotalDiffers", {
            savedSourceDifference: formatUsd(savedSourceDifference, 0, 2),
          })}
        </ErrorText>
      )}
    </div>
  );
}

function SupplierSourceOptions({
  availableSuppliers,
  formatUsd,
}: {
  availableSuppliers: ReturnType<typeof useEditMixBatchDialogState>["availableSuppliers"];
  formatUsd: (
    amount: number | string | null | undefined,
    minimumFractionDigits?: number,
    maximumFractionDigits?: number
  ) => string;
}) {
  const { t, tNode } = useModuleTranslation(mixbatchesCatalog);
  return (
    <SelectContent>
      {availableSuppliers?.filter(hasSupplierId).map((stock) => (
        <SelectItem key={stock.supplierId} value={stock.supplierId.toString()}>
          {tNode("mixbatches.kgKg", {
            supplierName: stock.supplierName,
            remainingKg: formatNumber(parseFloat(stock.remainingKg)),
            costPerKgUsd: formatUsd(parseFloat(stock.costPerKgUsd || stock.costPerKg || "0"), 4),
          })}
        </SelectItem>
      ))}
      {(!availableSuppliers || availableSuppliers.length === 0) && (
        <SelectItem value="__none__" disabled>
          {t("mixbatches.noSupplierStockAvailable")}
        </SelectItem>
      )}
    </SelectContent>
  );
}
