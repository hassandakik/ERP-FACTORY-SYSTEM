import { Portal as TooltipPortal } from "@radix-ui/react-tooltip";
import { Info } from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import type { ReportData } from "../types";

const DISPOSAL_FEE = 0.1;
const formula = "(Bales Produced Selling Value ÷ Bales Produced Weight excl. Wipers & Garbage) − (Total Wipers & Garbage Weight × Overall Balance on Table Cumulative Rate)";

const decimal = (value: number) =>
  value.toLocaleString("en-US", { maximumFractionDigits: 10 });
const resultText = (value: number) =>
  value.toLocaleString("en-US", { minimumFractionDigits: 4, maximumFractionDigits: 4 });

/** Experimental display only: preserve the requested arithmetic, including its mixed units. */
export function ProductionExperimentalRate({ data }: { data: ReportData }) {
  const selling = data.production.totalValue;
  const baleKg = data.production.totalWeightKg;
  const wasteKg = data.wipersGarbage.totalWeightKg;
  const cumulativeRate = data.balanceOnTable.costPerKg;
  const sellingPerKg = selling / baleKg;
  const wasteCost = wasteKg * cumulativeRate;
  const result = sellingPerKg - wasteCost;
  const valid =
    data.valuationMode === "selling" &&
    baleKg > 0 &&
    wasteKg >= 0 &&
    [selling, baleKg, wasteKg, cumulativeRate, sellingPerKg, wasteCost, result].every(Number.isFinite);
  const breakdown = valid
    ? `($${decimal(selling)} ÷ ${decimal(baleKg)} kg) − (${decimal(wasteKg)} kg × $${decimal(cumulativeRate)}/kg) = ${resultText(result)}`
    : "Calculation unavailable";

  return (
    <div className="flex flex-col items-center border-t border-blue-200 dark:border-blue-800/40 pt-2 pb-1 mt-1">
      <div className="text-xs text-muted-foreground" data-testid="text-disposal-fee">
        Disposal Fees: ${DISPOSAL_FEE.toFixed(2)}
      </div>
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
              aria-label={formula + ". " + breakdown + ". Disposal fee: $0.10 (display only)."}
            >
              <span className="break-all">{valid ? resultText(result) : "—"}</span>
              <Info className="h-3 w-3 shrink-0 text-muted-foreground" aria-hidden="true" />
            </button>
          </TooltipTrigger>
          <TooltipPortal>
            <TooltipContent className="max-w-[min(26rem,calc(100vw-2rem))] space-y-1" side="top">
              <p className="font-semibold">{formula}</p>
              {valid && (
                <>
                  <p>Bales Produced Selling Value: ${decimal(selling)}</p>
                  <p>Bales Produced Weight (excl. Wipers &amp; Garbage): {decimal(baleKg)} kg</p>
                  <p>Selling Value ÷ Bales Produced Weight: ${decimal(sellingPerKg)}/kg</p>
                  <p>Total Wipers &amp; Garbage Weight: {decimal(wasteKg)} kg</p>
                  <p>Overall Balance on Table Cumulative Rate: ${decimal(cumulativeRate)}/kg</p>
                  <p>Waste Weight × Cumulative Rate: ${decimal(wasteCost)}</p>
                </>
              )}
              <p className="border-t pt-1 font-semibold tabular-nums">{breakdown}</p>
              <p className="text-xs text-muted-foreground">
                Disposal fee: $0.10 (shown separately; not included in the requested formula).
                Experimental only: subtracts a dollar amount from a per-kg rate; not a true $/kg rate or a posted accounting value.
              </p>
            </TooltipContent>
          </TooltipPortal>
        </Tooltip>
      </TooltipProvider>
    </div>
  );
}
