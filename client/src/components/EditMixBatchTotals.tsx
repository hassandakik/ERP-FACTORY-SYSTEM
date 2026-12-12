import { formatNumber } from "@/lib/formatNumber";
import { ViewUsd } from "@/components/ViewUsd";
import type { useEditMixBatchDialogState } from "./useEditMixBatchDialogState";

type TotalsProps = Pick<
  ReturnType<typeof useEditMixBatchDialogState>,
  "belowUsed" | "blendedCostPerKg" | "currentUsedKg" | "hasMissingCurrentRates" | "historicalSourcesLocked" | "recordedBatchCost" | "totalCost" | "totalWeight"
>;

/** Recorded values and the estimate remain separate in the edit dialog. */
export function EditMixBatchTotals({ belowUsed, blendedCostPerKg, currentUsedKg, hasMissingCurrentRates, historicalSourcesLocked, recordedBatchCost, totalCost, totalWeight }: TotalsProps) {
  return (
    <>
    {/* Totals */}
    <div className="grid grid-cols-1 gap-3 rounded-md bg-muted p-4 min-[480px]:grid-cols-3 sm:gap-4">
      <div>
        <p className="text-sm text-muted-foreground">Total Weight</p>
        <p className={`text-2xl font-bold font-mono ${belowUsed ? "text-destructive" : ""}`}>
          {formatNumber(totalWeight)} kg
        </p>
        {belowUsed && (
          <p className="text-xs text-destructive mt-1">Below already-used {formatNumber(currentUsedKg)} kg</p>
        )}
      </div>
      <div>
        <p className="text-sm text-muted-foreground">
          {historicalSourcesLocked ? "Recorded total cost" : "Estimated total cost if saved"}
        </p>
        <p className="text-2xl font-bold font-mono">
          {hasMissingCurrentRates ? (
            "Unavailable"
          ) : (
            <ViewUsd
              value={historicalSourcesLocked ? recordedBatchCost.totalCost : totalCost}
              precision={[0, 4]}
            />
          )}
        </p>
      </div>
      <div>
        <p className="text-sm text-muted-foreground">
          {historicalSourcesLocked ? "Recorded blended cost/kg" : "Estimated blended cost/kg if saved"}
        </p>
        <p className="text-2xl font-bold font-mono" data-testid="text-edit-current-estimate">
          {hasMissingCurrentRates ? (
            "Unavailable"
          ) : (
            <ViewUsd
              value={historicalSourcesLocked ? recordedBatchCost.costPerKg : blendedCostPerKg}
              precision={4}
            />
          )}
        </p>
      </div>
    </div>

    {hasMissingCurrentRates && (
      <p role="alert" className="text-xs text-warning-soft-foreground">
        One or more suppliers have no current USD rate. The current-rate estimate is unavailable; their recorded
        historical costs remain unchanged.
      </p>
    )}
    <p className="text-xs text-muted-foreground" data-testid="mix-batch-cost-basis-notice">
      {historicalSourcesLocked
        ? "Completed batch: the recorded supplier source costs and blended total match the saved batch list. Current supplier rates may differ; changing the historical valuation requires a reviewed recost, not an ordinary edit."
        : "The estimate uses current supplier rates for proposed edits and is not a correction to recorded historical costs. Source changes require a server review and approval."}
    </p>
    </>
  );
}
