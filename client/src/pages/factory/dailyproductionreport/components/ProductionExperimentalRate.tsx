import { Portal as TooltipPortal } from "@radix-ui/react-tooltip";
import { Info } from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import type { ReportData } from "../types";
import { useUsdReportProjection } from "@/hooks/use-usd-report-projection";
import { formatProjectedUsd, type UsdReportProjection } from "@/lib/usdReportProjection";

const decimal = (value: number) =>
  value.toLocaleString("en-US", { maximumFractionDigits: 10 });
const resultText = (value: number) =>
  value.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 4, maximumFractionDigits: 4 });

/** Display-only adjusted rate per kg using the active production valuation. */
export function ProductionExperimentalRate({ data }: { data: ReportData }) {
  const projection = useUsdReportProjection();
  const view = experimentalRateView(data, projection);
  const { formula, valid, rateText, result, breakdown } = view;

  return (
    <div className="flex flex-col items-center border-t border-blue-200 dark:border-blue-800/40 pt-2 pb-1 mt-1">
      <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mt-1">
        Experimental Rate
      </span>
      <TooltipProvider delayDuration={150}>
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              className="flex max-w-full min-w-0 items-center justify-center gap-1 rounded-sm px-1 text-xl font-bold text-blue-600 dark:text-blue-400 tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
              <p className="text-xs text-muted-foreground">
                Experimental display only; uses the unrounded cumulative rate and does not change posted accounting values.
              </p>
            </TooltipContent>
          </TooltipPortal>
        </Tooltip>
      </TooltipProvider>
    </div>
  );
}

function experimentalRateView(data: ReportData, projection: UsdReportProjection) {
  const amountText = (value: number) =>
    projection.currencyCode === "USD" ? "$" + decimal(value) : formatProjectedUsd(projection, value, 0, 10);
  const rateText = (value: number) =>
    projection.currencyCode === "USD" ? resultText(value) : formatProjectedUsd(projection, value, 4, 4);
  // Match the Bales Produced card, whose total excludes wipers and garbage.
  const valueLabel = data.valuationMode === "selling" ? "Selling Value" : "Cost Value";
  const formula = "(Bales Produced Total " + valueLabel + " + (Wipers & Garbage Weight × Overall Balance on Table Cumulative Rate)) ÷ (Bales Produced Weight + Wipers & Garbage Weight)";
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
    : "Calculation unavailable";

  return { valueLabel, formula, value, baleKg, wasteKg, cumulativeRate, wasteCost, adjustedValue, totalKg, result, valid, breakdown, amountText, rateText };
}

function ExperimentalRateDetails({ view }: { view: ReturnType<typeof experimentalRateView> }) {
  const { valueLabel, value, baleKg, wasteKg, cumulativeRate, wasteCost, adjustedValue, totalKg, amountText } = view;
  return (
    <>
                  <p>Bales Produced Total {valueLabel}: {amountText(value)}</p>
                  <p>Bales Produced Weight (excl. Wipers &amp; Garbage): {decimal(baleKg)} kg</p>
                  <p>Total Wipers &amp; Garbage Weight: {decimal(wasteKg)} kg</p>
                  <p>Overall Balance on Table Cumulative Rate: {amountText(cumulativeRate)}/kg</p>
                  <p>Waste Weight × Cumulative Rate: {amountText(wasteCost)}</p>
                  <p>Adjusted {valueLabel}: {amountText(adjustedValue)}</p>
                  <p>Combined Weight: {decimal(totalKg)} kg</p>
                </>
  );
}
