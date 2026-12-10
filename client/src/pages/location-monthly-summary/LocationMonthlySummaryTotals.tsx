// Extracted from ./LocationMonthlySummary.tsx
import { ArrowDownToLine, ArrowUpFromLine, Package, DollarSign, ArrowRight } from "lucide-react";
import type { AuthMe } from "@shared/apiTypes";
import type { useLocationMonthlySummaryState } from "./useLocationMonthlySummaryState";

export function LocationMonthlySummaryTotals({
  fmtQty,
  data,
  uom,
  posUser,
  fmtVal,
  fmtRate,
}: {
  fmtQty: (value: unknown) => string;
  data: NonNullable<ReturnType<typeof useLocationMonthlySummaryState>["data"]>;
  uom: string;
  posUser: AuthMe | undefined;
  fmtVal: (value: unknown) => string;
  fmtRate: (value: unknown) => string;
}) {
  return (
    <div className="flex flex-wrap gap-3 items-stretch">
      <div className="flex-1 min-w-[140px] rounded-xl border bg-card p-4 flex flex-col gap-1">
        <div className="flex items-center gap-2 text-xs text-muted-foreground font-medium uppercase tracking-wide">
          <ArrowDownToLine className="h-3.5 w-3.5 text-success-soft-foreground" />
          Total Stock In
        </div>
        <div className="text-xl font-bold font-mono text-success-soft-foreground">
          {fmtQty(data.grandTotal.inwardQty)} <span className="text-sm font-normal text-muted-foreground">{uom}</span>
        </div>
        {!posUser && (
          <div className="text-xs font-mono text-muted-foreground">{fmtVal(data.grandTotal.inwardValue)}</div>
        )}
      </div>

      <div className="flex items-center self-center text-muted-foreground/40">
        <ArrowRight className="h-4 w-4 rtl:-scale-x-100" />
      </div>

      <div className="flex-1 min-w-[140px] rounded-xl border bg-card p-4 flex flex-col gap-1">
        <div className="flex items-center gap-2 text-xs text-muted-foreground font-medium uppercase tracking-wide">
          <ArrowUpFromLine className="h-3.5 w-3.5 text-destructive-soft-foreground" />
          Total Stock Out
        </div>
        <div className="text-xl font-bold font-mono text-destructive-soft-foreground">
          {fmtQty(data.grandTotal.outwardQty)} <span className="text-sm font-normal text-muted-foreground">{uom}</span>
        </div>
        {!posUser && (
          <div className="text-xs font-mono text-muted-foreground">{fmtVal(data.grandTotal.outwardValue)}</div>
        )}
      </div>

      <div className="flex items-center self-center text-muted-foreground/40">
        <ArrowRight className="h-4 w-4 rtl:-scale-x-100" />
      </div>

      <div className="flex-1 min-w-[140px] rounded-xl border bg-card p-4 flex flex-col gap-1">
        <div className="flex items-center gap-2 text-xs text-muted-foreground font-medium uppercase tracking-wide">
          <Package className="h-3.5 w-3.5 text-primary" />
          Closing Stock
        </div>
        <div
          className={`text-xl font-bold font-mono ${data.grandTotal.closingQty < 0 ? "text-destructive-soft-foreground" : "text-foreground"}`}
        >
          {fmtQty(data.grandTotal.closingQty)} <span className="text-sm font-normal text-muted-foreground">{uom}</span>
        </div>
        {!posUser && (
          <div className="text-xs font-mono text-muted-foreground">{fmtVal(data.grandTotal.closingValue)}</div>
        )}
      </div>

      {!posUser && (
        <>
          <div className="flex items-center self-center text-muted-foreground/40">
            <ArrowRight className="h-4 w-4 rtl:-scale-x-100" />
          </div>
          <div className="flex-1 min-w-[140px] rounded-xl border bg-primary/5 p-4 flex flex-col gap-1">
            <div className="flex items-center gap-2 text-xs text-muted-foreground font-medium uppercase tracking-wide">
              <DollarSign className="h-3.5 w-3.5 text-primary" />
              Closing Value
            </div>
            <div className="text-xl font-bold font-mono text-primary">{fmtVal(data.grandTotal.closingValue)}</div>
            <div className="text-xs font-mono text-muted-foreground">
              avg {fmtRate(data.grandTotal.closingRate)} / {uom}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
