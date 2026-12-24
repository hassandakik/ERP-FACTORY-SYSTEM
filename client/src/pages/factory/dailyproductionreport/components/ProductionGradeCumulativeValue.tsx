import { formatKg } from "@/lib/format";
import { Portal as TooltipPortal } from "@radix-ui/react-tooltip";
import { Info } from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import type { ReportData } from "../types";
import { useCompactDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";

/** Display-only comparison with the existing cumulative table rate, not posted profit. */
export function ProductionGradeCumulativeValue({ data }: { data: ReportData }) {
  const fmtMoney = useCompactDisplayUsdFormatter();
  const value = data.production.totalValue;
  const weightKg = data.production.totalWeightKg;
  const rate = data.balanceOnTable.costPerKg;
  const materialValue = weightKg * rate;
  const difference = value - materialValue;
  const valueLabel = data.valuationMode === "selling" ? "Selling Value" : "Cost Value";
  const valid = [value, weightKg, rate, materialValue, difference].every(Number.isFinite);
  // Show the rate's stored precision, rather than multiplying the rounded display rate.
  const rateText = valid ? fmtMoney(rate, 3, 10) + "/kg" : "—";
  const formula = valueLabel + " − (Bales Produced Weight × Overall Balance on Table Cumulative Rate)";
  const breakdown = valid
    ? fmtMoney(value) + " − (" + formatKg(weightKg) + " × " + rateText + ") = " + fmtMoney(difference)
    : "Calculation unavailable";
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
                <p>Bales Produced Weight (excl. Wipers &amp; Garbage): {formatKg(weightKg)}</p>
                <p>Overall Balance on Table Cumulative Rate: {rateText}</p>
                <p>Weight × Cumulative Rate: {fmtMoney(materialValue)}</p>
              </>
            )}
            <p className="border-t pt-1 font-semibold tabular-nums">{breakdown}</p>
            <p className="text-xs text-muted-foreground">
              Display only; uses the unrounded rate and does not change posted profit.
            </p>
          </TooltipContent>
        </TooltipPortal>
      </Tooltip>
    </TooltipProvider>
  );
}
