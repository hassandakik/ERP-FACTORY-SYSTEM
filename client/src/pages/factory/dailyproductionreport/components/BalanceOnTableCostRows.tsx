import { formatNumber } from "@/lib/format/numbers";
import type { ReportData } from "../types";
import { useCompactDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { StatRow } from "./StatRow";
import { ProductionSummaryFormulaScope, ProductionSummaryMetric } from "./ProductionSummaryMetric";

function RunningRateRow({ running }: { running: ReportData["runningTableBalance"] }) {
  const fmtMoney = useCompactDisplayUsdFormatter();
  const fmtRate = (value: number) => fmtMoney(value, 3, 4);
  const rate = running?.costPerKg;
  const displayRate = rate == null ? "—" : fmtRate(rate);
  const valid =
    running != null &&
    rate != null &&
    running.weightKg > 0 &&
    [running.weightKg, running.value, rate].every(Number.isFinite);
  const details = [
    ...(valid
      ? [
          `Remaining rolling weight: ${formatNumber(running.weightKg, { language: "en", maximumFractionDigits: 10 })} kg`,
          `Remaining rolling value (rounded to cents): ${fmtMoney(running.value)}`,
          `Rounded inputs: ${fmtMoney(running.value)} ÷ ${formatNumber(running.weightKg, { language: "en", maximumFractionDigits: 10 })} kg`,
          `Server running rate (up to 10 decimals): ${fmtMoney(rate, 10, 10)}/kg`,
          "The server divides the unrounded remaining value by the remaining weight before rounding the rate; the displayed value is rounded to cents.",
        ]
      : ["Running rate unavailable: no remaining weight, inconsistent history, or missing data."]),
    "For each business day, add original mix batches at their stored costs before removing produced bales.",
    "Daily blended rate = (Opening rolling value + Incoming batch cost) ÷ (Opening rolling kg + Incoming batch kg).",
    "Remaining kg = Opening rolling kg + Incoming batch kg − Produced bale kg.",
    "Remaining rolling value = Remaining kg × Daily blended rate. If remaining kg is zero, reset the value to zero.",
    "Repeat from the first available business date through the selected end date. Carry-forward mix batches are excluded.",
    "Display only; does not change the cumulative rate, accounting, or posted costs.",
  ];
  return (
    <div className="flex items-center justify-between gap-1 py-1">
      <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        Running Rate (display only)
      </span>
      <ProductionSummaryFormulaScope>
        <ProductionSummaryMetric
          className="text-sm font-bold tabular-nums shrink-0"
          testId="text-running-rate"
          formula={{
            label: "Running Rate",
            formula: "Remaining rolling value ÷ Remaining rolling weight",
            details,
            result: valid ? displayRate + "/kg" : "Unavailable",
          }}
        >
          {displayRate}
        </ProductionSummaryMetric>
      </ProductionSummaryFormulaScope>
    </div>
  );
}

/** Cumulative Rate and Value, plus the display-only Running Rate when the server sends it. */
export function BalanceOnTableCostRows({
  balance,
  running,
}: {
  balance?: ReportData["balanceOnTable"];
  running?: ReportData["runningTableBalance"];
}) {
  const fmtMoney = useCompactDisplayUsdFormatter();
  const fmtRate = (value: number) => fmtMoney(value, 3, 4);
  return (
    <>
      <StatRow label="Cumulative Rate" value={fmtRate(balance?.costPerKg ?? 0)} />
      <StatRow label="Value" value={fmtMoney(balance?.value ?? 0)} />
      {running !== undefined && (
        <div
          className="space-y-0.5 border-t border-violet-200 dark:border-violet-800/50 pt-1"
          data-testid="running-balance-on-table"
        >
          <RunningRateRow running={running} />
        </div>
      )}
    </>
  );
}
