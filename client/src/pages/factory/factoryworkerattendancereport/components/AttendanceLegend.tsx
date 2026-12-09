/**
 * AttendanceLegend — extracted presentational sub-component.
 *
 * Extracted from FactoryWorkerAttendanceReport.tsx during the god-file split.
 */
import { Badge } from "@/components/ui/badge";

export function AttendanceLegend() {
  return (
    <div className="flex flex-wrap items-center gap-4 rounded-xl border border-border bg-white/70 px-4 py-3 text-xs text-muted-foreground dark:border-blue-900/50 dark:bg-[hsl(var(--factory-hue)_52%_14%)]/80 print:hidden">
      <span className="flex items-center gap-1.5">
        <span className="inline-flex items-center justify-center w-4 h-4 rounded-xs bg-success-soft text-success-soft-foreground text-[11px] font-bold">
          P
        </span>
        Present
      </span>
      <span className="flex items-center gap-1.5">
        <span className="inline-flex items-center justify-center w-4 h-4 rounded-xs bg-destructive-soft text-destructive-soft-foreground text-[11px] font-bold">
          A
        </span>
        Absent
      </span>
      <span className="flex items-center gap-1.5">
        <span className="text-muted-foreground/40">—</span>
        Not recorded
      </span>
      <span className="flex items-center gap-1.5">
        <Badge
          variant="outline"
          className="text-[11px] text-warning-soft-foreground border-warning-soft-border px-1 py-0 h-auto"
        >
          Sa/Su
        </Badge>
        Weekend
      </span>
    </div>
  );
}
