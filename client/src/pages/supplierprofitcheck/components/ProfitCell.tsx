import { formatFixed } from "@/lib/format";
/**
 * ProfitCell — extracted sub-component.
 *
 * Extracted from SupplierProfitCheck.tsx during the Phase 4 god-file split.
 */

import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";

export function ProfitCell({ value, pct }: { value: number | null; pct: number | null }) {
  const formatDisplayUsd = useDisplayUsdFormatter();
  if (value == null) return <span className="text-muted-foreground text-xs">—</span>;
  const positive = value >= 0;
  return (
    <div
      className={`text-end font-semibold tabular-nums ${positive ? "text-success-soft-foreground" : "text-destructive-soft-foreground"}`}
    >
      <div
        className={`inline-block rounded-full px-2 py-0.5 text-xs ${positive ? "bg-success-soft" : "bg-destructive-soft"}`}
      >
        {value < 0 ? "-" : value > 0 ? "+" : ""}
        {formatDisplayUsd(Math.abs(value), 2)}
      </div>
      {pct != null && <div className="text-[11px] font-normal opacity-70">{formatFixed(Math.abs(pct), 1)}%</div>}
    </div>
  );
}
