// Extracted from ./ProductionTabPanelCardSummaryBar.tsx
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { getProductionSummaryFormulas, ProductionSummaryMetric } from "./ProductionSummaryMetric";
import { useProductionTabPanelState } from "./ProductionTabPanelSection";
import { FIGURE_LABEL_CLASS } from "./productionLook";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

export type SummaryState = ReturnType<typeof useProductionTabPanelState>;
export type SummaryFormulas = ReturnType<typeof getProductionSummaryFormulas>;

const LOSS_FILL = "bg-destructive/70 dark:bg-destructive-soft-foreground/70";

/** Profit first, then the selling value and the cost it comes from. */
export function ProductionMoneySummary({
  data,
  productionProfitMarginPct,
  productionProfitValue: profit,
  valuationMode,
  formulas,
}: Pick<SummaryState, "data" | "productionProfitMarginPct" | "productionProfitValue" | "valuationMode"> & {
  formulas: SummaryFormulas;
}) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const loss = profit < 0;
  return (
    <div className="space-y-6">
      <div>
        <p className={FIGURE_LABEL_CLASS}>{t("factory-production.profit")}</p>
        <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-2">
          <ProductionSummaryMetric
            className="text-4xl font-semibold tracking-tight tabular-nums sm:text-5xl"
            testId="text-profit-value"
            formula={formulas.profit}
          >
            {profit > 0 ? "+" : ""}
            {formulas.profit.result}
          </ProductionSummaryMetric>
          <MarginBadge profit={profit}>
            {t("factory-production.margin")}
            <ProductionSummaryMetric
              className="font-semibold tabular-nums"
              testId="text-profit-margin"
              formula={formulas.margin}
            >
              {productionProfitMarginPct.toFixed(1)}%
            </ProductionSummaryMetric>
          </MarginBadge>
        </div>
      </div>
      <div className="space-y-4">
        <CostShareBar value={data?.summary.productionValue ?? 0} profit={profit} />
        <div className="flex flex-wrap gap-x-10 gap-y-3">
          <MoneyPart
            dot={loss ? "bg-primary" : undefined}
            label={
              valuationMode === "selling" ? t("factory-production.sellingValue") : t("factory-production.costValue")
            }
          >
            <ProductionSummaryMetric
              className="text-lg font-semibold tabular-nums"
              testId="text-production-value"
              formula={formulas.value}
            >
              {formulas.value.result}
            </ProductionSummaryMetric>
          </MoneyPart>
          <MoneyPart dot={loss ? undefined : "bg-primary"} label={t("factory-production.weightCost")}>
            <ProductionSummaryMetric
              className="text-lg font-semibold tabular-nums"
              testId="text-weight-cost"
              formula={formulas.weightCost}
            >
              {formulas.weightCost.result}
            </ProductionSummaryMetric>
          </MoneyPart>
        </div>
      </div>
    </div>
  );
}

function MarginBadge({ profit, children }: { profit: number; children: ReactNode }) {
  const tone =
    profit > 0
      ? "bg-success-soft text-success-soft-foreground"
      : profit < 0
        ? "bg-destructive-soft text-destructive-soft-foreground"
        : "bg-muted text-muted-foreground";
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium", tone)}>
      {children}
    </span>
  );
}

/** The cost and the profit that make up the selling value; on a loss, the selling value and what is missing. */
function CostShareBar({ value, profit }: { value: number; profit: number }) {
  const cost = value - profit;
  const whole = Math.max(value, cost);
  if (whole <= 0) return null;
  const share = Math.min(100, Math.max(0, (Math.min(value, cost) / whole) * 100));
  return (
    <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
      <div className="bg-primary" style={{ width: `${share}%` }} />
      <div className={cn("flex-1", profit < 0 ? LOSS_FILL : "bg-success")} />
    </div>
  );
}

function MoneyPart({ dot, label, children }: { dot?: string; label: string; children: ReactNode }) {
  return (
    <div>
      <p className={cn("flex items-center gap-2", FIGURE_LABEL_CLASS)}>
        {dot && <span className={cn("h-2 w-2 rounded-full", dot)} aria-hidden="true" />}
        {label}
      </p>
      {children}
    </div>
  );
}
