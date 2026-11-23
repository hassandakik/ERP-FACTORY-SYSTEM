// Extracted from ./ProductionBonusWeeklySheetView.tsx
import { Check } from "lucide-react";
import type { BonusSheetDay } from "@/pages/factory/productiontargets/ProductionBonusWeeklySheetLinkedDailyProgressHelpers";
import type { BonusSheetWorker } from "@/pages/factory/productiontargets/ProductionBonusWeeklySheetLinkedDailyProgressHelpers";
import type { ReactNode } from "react";
import type { useProductionBonusWeeklySheetState } from "./ProductionBonusWeeklySheetLinkedDailyProgress";

export function ProductionBonusWeeklySheetSection4({
  span,
  day,
  date,
  worker,
  achieved,
  percent,
  issue,
  memberIds,
  renderDayActions,
  visibleWorkers,
}: {
  span: number;
  day: (BonusSheetDay & { linkedMemberIds: number[] }) | null;
  date: string;
  worker: BonusSheetWorker;
  achieved: boolean;
  percent: number;
  issue: string;
  memberIds: number[];
  renderDayActions: ((workerId: number, date: string) => ReactNode) | undefined;
  visibleWorkers: ReturnType<typeof useProductionBonusWeeklySheetState>["visibleWorkers"];
}) {
  return (
    <td
      rowSpan={span}
      data-testid={day && day.linkedMemberIds.length > 1 ? `linked-daily-cell-${date}-${worker.workerId}` : undefined}
      data-linked-daily-target={day && day.linkedMemberIds.length > 1 ? "true" : undefined}
      className="border-b border-r border-border/40 p-1.5 align-middle"
    >
      {day ? (
        <div
          className={
            "relative flex min-h-[76px] flex-col justify-center rounded-xl border px-3 py-3 transition-colors " +
            (achieved
              ? "border-emerald-500/30 bg-emerald-500/15 dark:bg-emerald-800/35"
              : day.linkedMemberIds.length > 1
                ? "border-violet-500/30 bg-violet-500/[0.07] dark:bg-violet-500/[0.12]"
                : "border-border/60 bg-muted/30 hover:bg-muted/60")
          }
          style={span > 1 ? { minHeight: span * 80 - 4 } : undefined}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="whitespace-nowrap font-bold tabular-nums">
              <span className="text-lg">{day.produced}</span>
              <span className="ml-1 text-xs font-normal text-muted-foreground">/ {day.target}</span>
            </div>
            {achieved ? (
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white shadow-sm">
                <Check className="h-4 w-4" strokeWidth={3} aria-label="Target met" />
              </span>
            ) : (
              <span
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full p-[4px]"
                role="img"
                aria-label={String(percent) + "% of daily target"}
                style={{ background: "conic-gradient(#34d399 " + percent + "%, #47556944 0)" }}
              >
                <span className="h-full w-full rounded-full bg-card" />
              </span>
            )}
          </div>
          <div
            className="mt-1 max-w-[132px] truncate text-[11px] font-medium text-muted-foreground"
            title={day.category}
          >
            {day.category || "—"}
          </div>
          {day.linkedMemberIds.length > 1 && (
            <div className="mt-1 text-[10px] font-semibold text-violet-600 dark:text-violet-300">
              Shared daily target · {day.linkedMemberIds.length} workers
            </div>
          )}
          {issue && (
            <div className="mt-1 max-w-[132px] truncate text-[10px] text-amber-600 dark:text-amber-400" title={issue}>
              {issue}
            </div>
          )}
          {memberIds.map((workerId) => {
            const action = renderDayActions?.(workerId, date);
            if (!action) return null;
            const memberName = visibleWorkers.find((entry) => entry.workerId === workerId)?.workerName;
            return (
              <div key={workerId}>
                {span > 1 && (
                  <div className="mt-1 text-[10px] text-muted-foreground" dir="auto">
                    {memberName}
                  </div>
                )}
                {action}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="flex min-h-[76px] items-center justify-center rounded-xl border border-dashed border-border/40 text-muted-foreground/50">
          —
        </div>
      )}
    </td>
  );
}
