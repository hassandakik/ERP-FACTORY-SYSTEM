import type { ReactNode } from "react";
import { formatKg } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ProductionSummaryMetric } from "./ProductionSummaryMetric";
import type { SummaryFormulas, SummaryState } from "./ProductionMoneySummary";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

/** Productions − Original Batches = Total, written as a sum. */
export function ProductionWeightSummary({
  data,
  formulas,
}: Pick<SummaryState, "data"> & { formulas: SummaryFormulas }) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const origKg = data?.rawMaterial.totalWeightKg ?? 0;
  const productionsKg = (data?.production.totalWeightKg ?? 0) + (data?.wipersGarbage.totalWeightKg ?? 0);
  // Total = Productions − Original Batches (material consumed → finished goods + waste)
  const totalKg = productionsKg - origKg;
  return (
    <div className="w-full">
      <WeightLine label={t("factory-production.productions")}>
        <ProductionSummaryMetric
          className="font-semibold"
          testId="text-weight-productions"
          formula={formulas.productions}
        >
          {formatKg(productionsKg)}
        </ProductionSummaryMetric>
      </WeightLine>
      <WeightLine sign="−" label={t("factory-production.originalBatches")}>
        <ProductionSummaryMetric className="font-semibold" testId="text-weight-batches" formula={formulas.batches}>
          {formatKg(origKg)}
        </ProductionSummaryMetric>
      </WeightLine>
      <WeightLine sign="=" label={t("factory-production.total")} className="mt-2 border-t border-border pt-4">
        <ProductionSummaryMetric
          className={cn(
            "text-2xl font-semibold tracking-tight",
            totalKg >= 0 ? "text-success-soft-foreground" : "text-destructive-soft-foreground"
          )}
          testId="text-weight-total"
          formula={formulas.total}
        >
          {formatKg(totalKg)}
        </ProductionSummaryMetric>
      </WeightLine>
    </div>
  );
}

function WeightLine(props: { sign?: string; label: string; className?: string; children: ReactNode }) {
  return (
    <div className={cn("flex items-baseline justify-between gap-4 py-2 tabular-nums", props.className)}>
      <span className="text-sm text-muted-foreground">
        {props.sign && <span className="me-1.5">{props.sign}</span>}
        {props.label}
      </span>
      {props.children}
    </div>
  );
}
