import { formatNumber } from "@/lib/formatNumber";
import { buildPlannerMixDraft } from "./plannerMixBatchSources";
import type { FixedProductionPlanRow } from "./fixedProductionPlannerCalculations";
import type { FixedProductionPlannerDialogProps } from "./FixedProductionPlannerDialogTypes";
import type { useFixedProductionPlannerDialogState } from "./useFixedProductionPlannerDialogState";

type Props = Pick<FixedProductionPlannerDialogProps, "rawStock" | "suppliers"> & {
  id: string;
  rows: FixedProductionPlanRow[];
  tons: number;
  tr: ReturnType<typeof useFixedProductionPlannerDialogState>["tr"];
};

export function PlannerMixCostPreview({ id, rows, tons, rawStock, suppliers, tr }: Props) {
  const draft = buildPlannerMixDraft(rows, tons, rawStock, suppliers);
  return (
    <section
      id={id}
      aria-label={tr("plannerBatchReview")}
      className="max-h-56 min-h-0 shrink-0 space-y-2 overflow-y-auto rounded-md border bg-muted/30 p-3 text-sm"
    >
      <p className="text-muted-foreground">{tr("plannerBatchReadOnly")}</p>
      {draft.ok ? (
        <>
          <div aria-live="polite" className="flex flex-wrap gap-x-5 gap-y-1 font-medium tabular-nums">
            <p>{tr("plannerBatchTotal", { tons: draft.tons, kg: formatNumber(draft.totalKg, 3) })}</p>
            <p>{tr("plannerBatchBlended", { rate: formatNumber(draft.costPerKgUsd, 6) })}</p>
            <p>{tr("plannerBatchEstimated", { cost: formatNumber(draft.totalCostUsd, 2, 2) })}</p>
          </div>
          <ul className="text-muted-foreground">
            {draft.sources.map((source) => (
              <li key={source.supplierId}>
                {source.category} · {source.supplierName} · {formatNumber(Number(source.weightKg), 3)} kg
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p role="alert">
          {draft.reason === "allocation"
            ? tr("plannerBatchAllocation")
            : tr("plannerBatchShortage", { category: draft.category, kg: formatNumber(draft.missingKg, 3) })}
        </p>
      )}
    </section>
  );
}
