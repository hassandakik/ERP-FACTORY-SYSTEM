import { Portal as TooltipPortal } from "@radix-ui/react-tooltip";
import { Info } from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { formatNumber } from "@/lib/format/numbers";
import { formatUsd } from "@/lib/moneyDisplay";
import type { ReportData } from "../types";
import { useUsdReportProjection } from "@/hooks/use-usd-report-projection";
import { formatProjectedUsd, type UsdReportProjection } from "@/lib/usdReportProjection";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog, factoryProductionText } from "@/i18n/catalog/factory-production";

const decimal = (value: number) => formatNumber(value, { language: "en", maximumFractionDigits: 10 });
const resultText = (value: number) => formatUsd(value, 4, 4);

/** Display-only adjusted rate per kg using the active production valuation. */
export function ProductionExperimentalRate({ data }: { data: ReportData }) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const projection = useUsdReportProjection();
  const view = experimentalRateView(data, projection);
  const { formula, valid, rateText, result, breakdown } = view;

  return (
    <div className="flex flex-col items-center border-t border-info-soft-border pt-2 pb-1 mt-1">
      <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mt-1">
        {t("factory-production.experimentalRate")}
      </span>
      <TooltipProvider delayDuration={150}>
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              className="flex max-w-full min-w-0 items-center justify-center gap-1 rounded-sm px-1 text-xl font-bold text-info tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              data-testid="text-production-experimental-rate"
              aria-label={formula + ". " + breakdown}
            >
              <span className="break-all">{valid ? rateText(result) : "—"}</span>
              <Info className="h-3 w-3 shrink-0 text-muted-foreground" aria-hidden="true" />
            </button>
          </TooltipTrigger>
          <TooltipPortal>
            <TooltipContent className="max-w-[min(26rem,calc(100vw-2rem))] space-y-1" side="top">
              <p className="font-semibold">{formula}</p>
              {valid && <ExperimentalRateDetails view={view} />}
              <p className="border-t pt-1 font-semibold tabular-nums">{breakdown}</p>
              <p className="text-xs text-muted-foreground">{t("factory-production.experimentalDisplayOnlyUses")}</p>
            </TooltipContent>
          </TooltipPortal>
        </Tooltip>
      </TooltipProvider>
    </div>
  );
}

function experimentalRateView(data: ReportData, projection: UsdReportProjection) {
  const amountText = (value: number) =>
    projection.currencyCode === "USD" ? formatUsd(value, 0, 10) : formatProjectedUsd(projection, value, 0, 10);
  const rateText = (value: number) =>
    projection.currencyCode === "USD" ? resultText(value) : formatProjectedUsd(projection, value, 4, 4);
  // Match the Bales Produced card, whose total excludes wipers and garbage.
  const valueLabel =
    data.valuationMode === "selling"
      ? factoryProductionText("factory-production.sellingValue")
      : factoryProductionText("factory-production.costValue");
  const formula = factoryProductionText("factory-production.balesProducedTotalWipersGarbage", { valueLabel });
  const value = data.production.totalValue;
  const baleKg = data.production.totalWeightKg;
  const wasteKg = data.wipersGarbage.totalWeightKg;
  const cumulativeRate = data.balanceOnTable.costPerKg;
  const wasteCost = wasteKg * cumulativeRate;
  const adjustedValue = value + wasteCost;
  const totalKg = baleKg + wasteKg;
  const result = totalKg > 0 ? adjustedValue / totalKg : NaN;
  const valid =
    !data.costsHidden &&
    baleKg >= 0 &&
    wasteKg >= 0 &&
    totalKg > 0 &&
    [value, baleKg, wasteKg, cumulativeRate, wasteCost, adjustedValue, totalKg, result].every(Number.isFinite);
  const breakdown = valid
    ? `(${amountText(value)} + (${decimal(wasteKg)} kg × ${amountText(cumulativeRate)}/kg)) ÷ (${decimal(baleKg)} kg + ${decimal(wasteKg)} kg) = ${rateText(result)}/kg`
    : factoryProductionText("factory-production.calculationUnavailable");

  return {
    valueLabel,
    formula,
    value,
    baleKg,
    wasteKg,
    cumulativeRate,
    wasteCost,
    adjustedValue,
    totalKg,
    result,
    valid,
    breakdown,
    amountText,
    rateText,
  };
}

function ExperimentalRateDetails({ view }: { view: ReturnType<typeof experimentalRateView> }) {
  const { tNode } = useModuleTranslation(factoryProductionCatalog);
  const { valueLabel, value, baleKg, wasteKg, cumulativeRate, wasteCost, adjustedValue, totalKg, amountText } = view;
  return (
    <>
      <p>{tNode("factory-production.balesProducedTotal", { valueLabel, amountText: amountText(value) })}</p>
      <p>{tNode("factory-production.balesProducedWeightExcl", { decimal: decimal(baleKg) })}</p>
      <p>{tNode("factory-production.totalWipersGarbageWeight", { decimal: decimal(wasteKg) })}</p>
      <p>{tNode("factory-production.overallBalanceOnTable", { amountText: amountText(cumulativeRate) })}</p>
      <p>{tNode("factory-production.wasteWeightCumulativeRate", { amountText: amountText(wasteCost) })}</p>
      <p>{tNode("factory-production.adjusted", { valueLabel, amountText: amountText(adjustedValue) })}</p>
      <p>{tNode("factory-production.combinedWeightKg", { decimal: decimal(totalKg) })}</p>
    </>
  );
}
