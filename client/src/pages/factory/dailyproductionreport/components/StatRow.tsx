import type { ReactNode } from "react";

/** One label and its figure on a line. */
export function StatRow({ label, value, sub }: { label: string; value: ReactNode; sub?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-2 text-sm">
      <span className="min-w-0 text-muted-foreground">{label}</span>
      <span className="text-end font-medium tabular-nums">
        {value}
        {sub && <span className="ms-1 text-xs font-normal text-muted-foreground">{sub}</span>}
      </span>
    </div>
  );
}
