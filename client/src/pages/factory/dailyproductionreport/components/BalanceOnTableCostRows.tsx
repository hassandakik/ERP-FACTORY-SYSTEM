import type { ReportData } from "../types";
import { useCompactDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { StatRow } from "./StatRow";

/** Cumulative Rate and Value of the balance on the table. */
export function BalanceOnTableCostRows({ balance }: { balance?: ReportData["balanceOnTable"] }) {
  const fmtMoney = useCompactDisplayUsdFormatter();
  return (
    <>
      <StatRow label="Cumulative Rate" value={fmtMoney(balance?.costPerKg ?? 0, 3, 4)} />
      <StatRow label="Value" value={fmtMoney(balance?.value ?? 0)} />
    </>
  );
}
