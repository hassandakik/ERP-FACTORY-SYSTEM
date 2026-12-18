import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export const retailFilterPanel = "min-w-0 space-y-4 rounded-xl border bg-card p-3 shadow-sm sm:p-4";
export const retailFilterField = "grid min-w-0 gap-1.5 text-sm font-medium [&_input]:min-w-0";
export const retailFilterSelect = "h-11 min-w-0 text-base sm:text-sm";
export const retailFilterActions =
  "flex flex-wrap items-center gap-2 border-t pt-3 [&_button]:min-h-11 sm:[&_button]:min-h-9";

export function RetailReportMetric({
  label,
  value,
  valueClassName,
}: {
  label: string;
  value: ReactNode;
  valueClassName?: string;
}) {
  return (
    <div className="min-w-0 space-y-1 rounded-xl border bg-card p-3 shadow-sm sm:p-4">
      <div className="text-xs font-medium leading-relaxed text-muted-foreground">{label}</div>
      <div className={cn("break-words text-lg font-semibold tabular-nums sm:text-xl", valueClassName)}>{value}</div>
    </div>
  );
}
