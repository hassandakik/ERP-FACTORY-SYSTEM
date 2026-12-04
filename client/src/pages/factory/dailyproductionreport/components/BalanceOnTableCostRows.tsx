import type { ReportData } from "../types";
import { fmtMoney, fmtRate } from "../utils";
import { StatRow } from "./StatRow";

/** Cumulative Rate and Value, plus the display-only Running Rate when the server sends it. */
export function BalanceOnTableCostRows({
  balance,
  running,
}: {
  balance?: ReportData["balanceOnTable"];
  running?: ReportData["runningTableBalance"];
}) {
  return (
    <>
      <StatRow label="Cumulative Rate" value={fmtRate(balance?.costPerKg ?? 0)} />
      <StatRow label="Value" value={fmtMoney(balance?.value ?? 0)} />
      {running !== undefined && (
        <div
          className="space-y-0.5 border-t border-violet-200 dark:border-violet-800/50 pt-1"
          data-testid="running-balance-on-table"
        >
          <StatRow
            label="Running Rate (display only)"
            value={running?.costPerKg == null ? "—" : fmtRate(running.costPerKg)}
          />
        </div>
      )}
    </>
  );
}
