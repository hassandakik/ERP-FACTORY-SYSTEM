import { formatNumber } from "@/lib/formatNumber";
import { ViewUsd } from "@/components/ViewUsd";
import type { useEditMixBatchDialogState } from "./useEditMixBatchDialogState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { mixbatchesCatalog } from "@/i18n/catalog/mixbatches";

type TotalsProps = Pick<
  ReturnType<typeof useEditMixBatchDialogState>,
  | "belowUsed"
  | "blendedCostPerKg"
  | "currentUsedKg"
  | "hasMissingCurrentRates"
  | "historicalSourcesLocked"
  | "recordedBatchCost"
  | "totalCost"
  | "totalWeight"
>;

/** Recorded values and the estimate remain separate in the edit dialog. */
export function EditMixBatchTotals({
  belowUsed,
  blendedCostPerKg,
  currentUsedKg,
  hasMissingCurrentRates,
  historicalSourcesLocked,
  recordedBatchCost,
  totalCost,
  totalWeight,
}: TotalsProps) {
  const { t, tNode } = useModuleTranslation(mixbatchesCatalog);
  return (
    <>
      {/* Totals */}
      <div className="grid grid-cols-1 gap-3 rounded-md bg-muted p-4 min-[480px]:grid-cols-3 sm:gap-4">
        <div>
          <p className="text-sm text-muted-foreground">{t("mixbatches.totalWeight")}</p>
          <p className={`text-2xl font-bold font-mono ${belowUsed ? "text-destructive" : ""}`}>
            {tNode("mixbatches.kg", { totalWeight: formatNumber(totalWeight) })}
          </p>
          {belowUsed && (
            <p className="text-xs text-destructive mt-1">
              {tNode("mixbatches.belowAlreadyUsedKg", { currentUsedKg: formatNumber(currentUsedKg) })}
            </p>
          )}
        </div>
        <MixBatchCostStat
          label={historicalSourcesLocked ? t("mixbatches.recordedTotalCost") : t("mixbatches.estimatedTotalCostIf")}
          value={historicalSourcesLocked ? recordedBatchCost.totalCost : totalCost}
          unavailable={hasMissingCurrentRates}
          precision={[0, 4]}
        />
        <MixBatchCostStat
          label={historicalSourcesLocked ? t("mixbatches.recordedBlendedCost") : t("mixbatches.estimatedBlendedCost")}
          value={historicalSourcesLocked ? recordedBatchCost.costPerKg : blendedCostPerKg}
          unavailable={hasMissingCurrentRates}
          precision={4}
          testId="text-edit-current-estimate"
        />
      </div>

      {hasMissingCurrentRates && (
        <p role="alert" className="text-xs text-warning-soft-foreground">
          {t("mixbatches.oneMoreSuppliersNo")}
        </p>
      )}
      <p className="text-xs text-muted-foreground" data-testid="mix-batch-cost-basis-notice">
        {historicalSourcesLocked ? t("mixbatches.completedBatch") : t("mixbatches.estimateUsesCurrent")}
      </p>
    </>
  );
}

function MixBatchCostStat({
  label,
  value,
  unavailable,
  precision,
  testId,
}: {
  label: string;
  value: number | string | null | undefined;
  unavailable: boolean;
  precision: number | readonly [number, number];
  testId?: string;
}) {
  const { t } = useModuleTranslation(mixbatchesCatalog);
  return (
    <div>
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="text-2xl font-bold font-mono" data-testid={testId}>
        {unavailable ? t("mixbatches.unavailable") : <ViewUsd value={value} precision={precision} />}
      </p>
    </div>
  );
}
