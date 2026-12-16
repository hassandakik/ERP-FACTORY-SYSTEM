// Extracted from ./ProductionTabPanelCardSummaryBar.tsx
import { Minus, TrendingDown, TrendingUp } from "lucide-react";
import { getProductionSummaryFormulas, ProductionSummaryMetric } from "./ProductionSummaryMetric";
import { useProductionTabPanelState } from "./ProductionTabPanelSection";

export type SummaryState = ReturnType<typeof useProductionTabPanelState>;
export type SummaryFormulas = ReturnType<typeof getProductionSummaryFormulas>;

export function ProductionMoneySummary({
  isOwner,
  productionProfitMarginPct,
  productionProfitValue,
  valuationMode,
  formulas,
}: Pick<SummaryState, "isOwner" | "productionProfitMarginPct" | "productionProfitValue" | "valuationMode"> & {
  formulas: SummaryFormulas;
}) {
  return (
    <div className="production-premium-metrics">
      {(!isOwner || valuationMode === "cost") && (
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {valuationMode === "selling" ? "Selling Value" : "Cost Value"}
          </span>
          <ProductionSummaryMetric
            className="text-base font-bold text-blue-600 dark:text-blue-400"
            testId="text-production-value"
            formula={formulas.value}
          >
            {formulas.value.result}
          </ProductionSummaryMetric>
        </div>
      )}
      {!isOwner && (
        <>
          <div className="w-px h-5 bg-border" />
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Weight Cost</span>
            <ProductionSummaryMetric
              className="text-base font-bold"
              testId="text-weight-cost"
              formula={formulas.weightCost}
            >
              {formulas.weightCost.result}
            </ProductionSummaryMetric>
          </div>
          <div className="w-px h-5 bg-border" />
          <ProductionProfitMetric productionProfitValue={productionProfitValue} formula={formulas.profit} />
          <div className="w-px h-5 bg-border" />
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Margin</span>
            <ProductionSummaryMetric
              className="text-base font-bold tabular-nums"
              testId="text-profit-margin"
              formula={formulas.margin}
            >
              {productionProfitMarginPct.toFixed(1)}%
            </ProductionSummaryMetric>
          </div>
        </>
      )}
    </div>
  );
}

function ProductionProfitMetric({
  productionProfitValue,
  formula,
}: {
  productionProfitValue: number;
  formula: SummaryFormulas["profit"];
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Profit</span>
      <ProductionSummaryMetric
        className={`text-base font-bold px-3 py-0.5 rounded-md ${
          productionProfitValue > 0
            ? "bg-success-soft text-success-soft-foreground"
            : productionProfitValue < 0
              ? "bg-destructive-soft text-destructive-soft-foreground"
              : "bg-muted text-muted-foreground"
        }`}
        testId="text-profit-value"
        formula={formula}
      >
        {productionProfitValue > 0 ? "+" : ""}
        {formula.result}
      </ProductionSummaryMetric>
      {productionProfitValue > 0 ? (
        <TrendingUp className="h-4 w-4 text-success-soft-foreground" />
      ) : productionProfitValue === 0 ? (
        <Minus className="h-4 w-4 text-muted-foreground" />
      ) : (
        <TrendingDown className="h-4 w-4 text-destructive-soft-foreground" />
      )}
    </div>
  );
}
