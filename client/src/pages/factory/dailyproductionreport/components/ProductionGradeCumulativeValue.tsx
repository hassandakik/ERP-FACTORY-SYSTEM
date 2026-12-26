import { formatKg } from "@/lib/format";
import { Portal as TooltipPortal } from "@radix-ui/react-tooltip";
import { Info } from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import type { ReportData } from "../types";
import { useCompactDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog, factoryProductionText } from "@/i18n/catalog/factory-production";

/** Display-only comparison with the existing cumulative table rate, not posted profit. */
export function ProductionGradeCumulativeValue({ data }: { data: ReportData }) {
  const { t, tNode } = useModuleTranslation(factoryProductionCatalog);
  const fmtMoney = useCompactDisplayUsdFormatter();
  const value = data.production.totalValue;
  const weightKg = data.production.totalWeightKg;
  const rate = data.balanceOnTable.costPerKg;
  const materialValue = weightKg * rate;
  const difference = value - materialValue;
  const valueLabel =
    data.valuationMode === "selling" ? t("factory-production.sellingValue") : t("factory-production.costValue");
  const valid = [value, weightKg, rate, materialValue, difference].every(Number.isFinite);
  // Show the rate's stored precision, rather than multiplying the rounded display rate.
  const rateText = valid ? fmtMoney(rate, 3, 10) + "/kg" : "—";
  const formula = factoryProductionText("factory-production.balesProducedWeightOverallBalance", { valueLabel });
  const breakdown = valid
    ? fmtMoney(value) + " − (" + formatKg(weightKg) + " × " + rateText + ") = " + fmtMoney(difference)
    : factoryProductionText("factory-production.calculationUnavailable");
  const tone =
    !valid || Math.round(difference * 100) === 0
      ? "text-muted-foreground"
      : difference > 0
        ? "text-success-soft-foreground"
        : "text-destructive-soft-foreground";

  return (
    <TooltipProvider delayDuration={150}>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            className="mx-auto flex max-w-full min-w-0 items-center justify-center gap-1 rounded-sm px-1 py-0.5 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={formula + ". " + breakdown}
            data-testid="production-grade-cumulative-value"
          >
            <span
              className={`text-sm font-bold tabular-nums wrap-break-word ${tone}`}
              data-testid="text-grade-cumulative-value"
            >
              {valid ? fmtMoney(difference) : "—"}
            </span>
            <Info className="h-3 w-3 shrink-0 text-muted-foreground" aria-hidden="true" />
          </button>
        </TooltipTrigger>
        <TooltipPortal>
          <TooltipContent className="max-w-[min(24rem,calc(100vw-2rem))] space-y-1" side="top">
            <p className="font-semibold">{formula}</p>
            {valid && (
              <>
                <p>
                  {valueLabel}: {fmtMoney(value)}
                </p>
                <p>{tNode("factory-production.balesProducedWeightExcl2", { weightKg: formatKg(weightKg) })}</p>
                <p>{tNode("factory-production.overallBalanceOnTable2", { rateText })}</p>
                <p>{tNode("factory-production.weightCumulativeRate", { fmtMoney: fmtMoney(materialValue) })}</p>
              </>
            )}
            <p className="border-t pt-1 font-semibold tabular-nums">{breakdown}</p>
            <p className="text-xs text-muted-foreground">{t("factory-production.displayOnlyUsesThe")}</p>
          </TooltipContent>
        </TooltipPortal>
      </Tooltip>
    </TooltipProvider>
  );
}
