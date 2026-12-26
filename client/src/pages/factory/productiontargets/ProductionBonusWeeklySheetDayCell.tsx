// Extracted from ./ProductionBonusWeeklySheetView.tsx
import { Check } from "lucide-react";
import type { BonusSheetDay } from "@/pages/factory/productiontargets/ProductionBonusWeeklySheetLinkedDailyProgressHelpers";
import type { BonusSheetWorker } from "@/pages/factory/productiontargets/ProductionBonusWeeklySheetLinkedDailyProgressHelpers";
import type { ReactNode } from "react";
import type { useProductionBonusWeeklySheetState } from "./ProductionBonusWeeklySheetLinkedDailyProgress";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog, factoryProductionText } from "@/i18n/catalog/factory-production";
export function ProductionBonusWeeklySheetDayCell({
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
  const { tNode } = useModuleTranslation(factoryProductionCatalog);
  return (
    <td
      rowSpan={span}
      data-testid={day && day.linkedMemberIds.length > 1 ? `linked-daily-cell-${date}-${worker.workerId}` : undefined}
      data-linked-daily-target={day && day.linkedMemberIds.length > 1 ? "true" : undefined}
      className="border-b border-e border-border/40 p-1.5 align-middle"
    >
      {day ? (
        <div
          className={
            "relative flex min-h-[84px] w-[14rem] max-w-full min-w-0 flex-col justify-center gap-2 rounded-lg border px-3 py-3 transition-colors " +
            bonusCellClass(achieved, day)
          }
          style={span > 1 ? { minHeight: span * 80 - 4 } : undefined}
        >
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <div className="min-w-0 break-words font-semibold tabular-nums">
              <span className="text-lg">{day.produced}</span>
              <span className="ms-1 text-sm font-normal text-muted-foreground">/ {day.target}</span>
            </div>
            {renderBonusProgress(achieved, day, percent)}
          </div>
          {day.target > 0 && <OfDailyTargetSection percent={percent} achieved={achieved} />}
          <div className="[overflow-wrap:anywhere] text-sm font-medium text-muted-foreground" title={day.category}>
            {day.category || "—"}
          </div>
          {day.linkedMemberIds.length > 1 && (
            <div className="text-xs font-semibold text-violet-600 dark:text-violet-300">
              {tNode("factory-production.sharedDailyTargetWorkers", { count: day.linkedMemberIds.length })}
            </div>
          )}
          {issue && (
            <div
              className="[overflow-wrap:anywhere] rounded-md border border-warning-soft-border bg-warning-soft px-2 py-1.5 text-xs leading-relaxed text-warning-soft-foreground"
              title={issue}
            >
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
                  <div className="mt-1 break-words text-xs text-muted-foreground" dir="auto">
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

function OfDailyTargetSection({ percent, achieved }: { percent: number; achieved: boolean }) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <div
      role="progressbar"
      aria-label={t("factory-production.ofDailyTarget", { percent: String(String(percent)) })}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      className="h-2 w-full overflow-hidden rounded-full bg-muted"
    >
      <div
        className={"h-full rounded-full " + (achieved ? "bg-success-soft-foreground" : "bg-primary")}
        style={{ width: percent + "%" }}
      />
    </div>
  );
}

function renderBonusProgress(achieved: boolean, day: BonusSheetDay & { linkedMemberIds: number[] }, percent: number) {
  return achieved ? (
    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-success-soft text-success-soft-foreground">
      <Check className="h-4 w-4" strokeWidth={3} aria-label={factoryProductionText("factory-production.targetMet")} />
    </span>
  ) : (
    <span className="text-sm font-medium tabular-nums text-muted-foreground">
      {day.target > 0 ? percent + "%" : "—"}
    </span>
  );
}

function bonusCellClass(achieved: boolean, day: BonusSheetDay & { linkedMemberIds: number[] }) {
  return achieved
    ? "border-success-soft-border bg-success-soft"
    : day.linkedMemberIds.length > 1
      ? "border-violet-500/30 bg-violet-500/[0.07] dark:bg-violet-500/[0.12]"
      : "border-border/60 bg-muted/30 hover:bg-muted/60";
}
