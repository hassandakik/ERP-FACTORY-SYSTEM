import { formatNumber } from "@/lib/formatNumber";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import type { useOffloadDialogModel } from "./OffloadDialogModel";

export function OffloadCalculationSummary({
  m,
  totalBales,
}: {
  m: Pick<ReturnType<typeof useOffloadDialogModel>, "manualCharges" | "poChargesTotal" | "totalCharges" | "additionalCostPerBale">;
  totalBales: number;
}) {
  const formatDisplayUsd = useDisplayUsdFormatter();
  if (!(m.totalCharges > 0 || totalBales > 0)) return null;
  return (
    <div className="rounded-lg border bg-muted/30 p-4 space-y-2">
      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Summary</p>
      <div className="space-y-1.5 text-sm">
        {m.manualCharges > 0 && (
          <div className="flex justify-between">
            <span className="text-muted-foreground">Manual Charges</span>
            <span className="font-medium tabular-nums">{formatDisplayUsd(m.manualCharges, 0, 2)}</span>
          </div>
        )}
        {m.poChargesTotal > 0 && (
          <div className="flex justify-between">
            <span className="text-muted-foreground">PO Charges (Freight, Docs, etc.)</span>
            <span className="font-medium tabular-nums">{formatDisplayUsd(m.poChargesTotal, 0, 2)}</span>
          </div>
        )}
        <div className="flex justify-between font-semibold border-t pt-2 mt-1">
          <span>Total Charges</span>
          <span className="tabular-nums" data-testid="text-total-charges">
            {formatDisplayUsd(m.totalCharges, 0, 2)}
          </span>
        </div>
        <div className="flex justify-between text-muted-foreground">
          <span>Total Bales</span>
          <span className="tabular-nums" data-testid="text-total-bales">
            {formatNumber(totalBales)}
          </span>
        </div>
        <div className="flex justify-between font-semibold border-t pt-2 mt-1">
          <span>Cost Added per Bale</span>
          <span className="tabular-nums" data-testid="text-cost-per-bale">
            {formatDisplayUsd(m.additionalCostPerBale, 0, 2)}
          </span>
        </div>
      </div>
    </div>
  );
}
