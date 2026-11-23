// Extracted from ./ProductionBonusWeeklySheet.tsx to keep that module under the source-size cap.
import { BarChart3, UsersRound } from "lucide-react";
import {
  ProductionBonusWeeklySheetSection,
  ProductionBonusWeeklySheetSection2,
  dollars,
  legacyWeeklyHint,
  linkedDailyProgress,
  productionTeamPeriodTotals,
  useProductionBonusWeeklySheetState,
  type Props,
} from "./ProductionBonusWeeklySheetLinkedDailyProgress";
import {
  ProductionBonusWeeklySheetProductionBonusMobileWorkers,
  ProductionBonusWeeklySheetSection3,
} from "./ProductionBonusWeeklySheetProductionBonusMobileWorkers";
import { ProductionBonusWeeklySheetSection1 } from "./ProductionBonusWeeklySheetSection1";
import { ProductionBonusWeeklySheetSection4 } from "./ProductionBonusWeeklySheetSection4";

export function ProductionBonusWeeklySheet(props: Props) {
  const {
    arrangedWorkers,
    dates,
    dayTotals,
    displayedTotal,
    dt,
    includesWeekly,
    loading,
    manualAmounts,
    manualMode,
    manuallyPaidIds,
    onAmountChange,
    onToggle,
    rangeLabel,
    renderDayActions,
    selected,
    t,
    totalExtra,
    totalProduced,
    totalTarget,
    totalWorkdays,
    visibleWorkers,
  } = useProductionBonusWeeklySheetState(props);

  return (
    <section
      className="overflow-hidden rounded-2xl border border-border/70 bg-card shadow-sm"
      aria-label={t("sheetView")}
      data-testid="production-bonus-daily-sheet"
    >
      <ProductionBonusWeeklySheetSection3 rangeLabel={rangeLabel} t={t} totalWorkdays={totalWorkdays} />
      <ProductionBonusWeeklySheetProductionBonusMobileWorkers
        arrangedWorkers={arrangedWorkers}
        dates={dates}
        displayedTotal={displayedTotal}
        dt={dt}
        includesWeekly={includesWeekly}
        loading={loading}
        manualAmounts={manualAmounts}
        manualMode={manualMode}
        manuallyPaidIds={manuallyPaidIds}
        onAmountChange={onAmountChange}
        onToggle={onToggle}
        renderDayActions={renderDayActions}
        selected={selected}
        t={t}
        totalExtra={totalExtra}
        totalProduced={totalProduced}
        totalTarget={totalTarget}
        visibleWorkers={visibleWorkers}
      />
      <div
        className="hidden max-h-[75vh] w-full overflow-auto overscroll-contain md:block phone-land:hidden"
        data-testid="production-daily-sheet-scroll-area"
      >
        <table className="w-full min-w-max border-separate border-spacing-0 text-sm">
          <ProductionBonusWeeklySheetSection2 dates={dates} t={t} />
          <tbody>
            {loading && (
              <tr>
                <td colSpan={dates.length + 3} className="px-4 py-12 text-center text-muted-foreground">
                  {t("loading")}
                </td>
              </tr>
            )}
            {!loading && !visibleWorkers.length && (
              <tr>
                <td colSpan={dates.length + 3} className="px-4 py-12 text-center text-muted-foreground">
                  {t("noRows")}
                </td>
              </tr>
            )}
            {!loading &&
              arrangedWorkers.map(({ worker, members, first }, index) => {
                const ready = worker.readyDays > 0;
                const made = worker.days.reduce((sum, day) => sum + day.produced, 0);
                const target = worker.days.reduce((sum, day) => sum + day.target, 0);
                const achievedWeek = target > 0 && made >= target;
                const teamPeriod = productionTeamPeriodTotals(members);
                return (
                  <tr key={worker.workerId} className="group hover:bg-muted/20">
                    {first && (
                      <ProductionBonusWeeklySheetSection1
                        members={members}
                        manualMode={manualMode}
                        manuallyPaidIds={manuallyPaidIds}
                        t={t}
                        selected={selected}
                        onToggle={onToggle}
                        index={index}
                        manualAmounts={manualAmounts}
                        onAmountChange={onAmountChange}
                      />
                    )}
                    {dates.map((date) => {
                      const day = linkedDailyProgress(worker, visibleWorkers, date);
                      const memberIndices =
                        day?.linkedMemberIds.map((workerId) =>
                          arrangedWorkers.findIndex((entry) => entry.worker.workerId === workerId)
                        ) ?? [];
                      const orderedIndices = [...memberIndices].sort((left, right) => left - right);
                      // A spanning cell must not cover unrelated category rows.
                      // When members are not adjacent, show the same shared result in
                      // their own cells rather than swallowing another worker's cell.
                      const canSpan =
                        orderedIndices.length > 1 &&
                        orderedIndices.every(
                          (position, offset) => position >= 0 && position === orderedIndices[0] + offset
                        );
                      if (canSpan && index !== orderedIndices[0]) return null;
                      const span = canSpan ? orderedIndices.length : 1;
                      const achieved = Boolean(day && day.target > 0 && day.produced >= day.target);
                      const percent =
                        day && day.target > 0
                          ? Math.min(100, Math.max(0, Math.round((day.produced / day.target) * 100)))
                          : 0;
                      const memberIds = canSpan && day ? day.linkedMemberIds : [worker.workerId];
                      const issues = [
                        ...new Set(
                          memberIds.flatMap((workerId) => {
                            const member = visibleWorkers.find((entry) => entry.workerId === workerId);
                            const entry = member?.days.find((value) => value.date === date);
                            return entry?.issue && !legacyWeeklyHint(entry.issue) && entry.status !== "weekly"
                              ? [entry.issue]
                              : [];
                          })
                        ),
                      ];
                      const issue = issues.join(" · ");
                      return (
                        <ProductionBonusWeeklySheetSection4
                          key={date}
                          span={span}
                          day={day}
                          date={date}
                          worker={worker}
                          achieved={achieved}
                          percent={percent}
                          issue={issue}
                          memberIds={memberIds}
                          renderDayActions={renderDayActions}
                          visibleWorkers={visibleWorkers}
                        />
                      );
                    })}
                    {first && (
                      <td
                        rowSpan={members.length}
                        data-testid={members.length > 1 ? `linked-period-total-${worker.workerId}` : undefined}
                        className="border-b border-r border-border/40 p-1.5 align-middle"
                      >
                        {members.length > 1 ? (
                          <div
                            className="flex h-full min-h-[76px] flex-col justify-center rounded-xl border border-violet-500/30 bg-violet-500/[0.08] px-3 py-3"
                            style={{ minHeight: members.length * 80 - 4 }}
                          >
                            <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-violet-700 dark:text-violet-300">
                              <UsersRound className="h-4 w-4" aria-hidden="true" />
                              Linked team total · {members.length} workers
                            </div>
                            <strong className="block text-right text-2xl font-bold tabular-nums">
                              {teamPeriod.produced}
                            </strong>
                            <span className="block text-right text-[11px] text-muted-foreground">
                              {t("target")}: {teamPeriod.target} · +{teamPeriod.extra} {t("extra")}
                            </span>
                            <div
                              className="mt-3 h-2.5 overflow-hidden rounded-full bg-violet-500/15"
                              role="progressbar"
                              aria-label="Linked team period target progress"
                              aria-valuemin={0}
                              aria-valuemax={100}
                              aria-valuenow={teamPeriod.percent}
                            >
                              <div
                                className="h-full rounded-full bg-violet-500 transition-all"
                                style={{ width: `${teamPeriod.percent}%` }}
                              />
                            </div>
                          </div>
                        ) : (
                          <div
                            className={
                              "flex min-h-[76px] items-center gap-3 rounded-xl border px-3 py-2.5 " +
                              (achievedWeek
                                ? "border-emerald-500/30 bg-emerald-500/10"
                                : "border-border/60 bg-muted/35")
                            }
                          >
                            <span
                              className={
                                "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg " +
                                (achievedWeek ? "bg-emerald-500/15 text-emerald-500" : "bg-muted text-muted-foreground")
                              }
                            >
                              <BarChart3 className="h-5 w-5" aria-hidden="true" />
                            </span>
                            <div className="text-right">
                              <strong className="block text-xl font-bold tabular-nums">{made}</strong>
                              <span className="whitespace-nowrap text-[11px] text-muted-foreground">
                                {t("target")}: {target} · +{worker.extra} {t("extra")}
                              </span>
                            </div>
                          </div>
                        )}
                      </td>
                    )}
                    <td className="border-b border-border/40 p-2 text-right align-middle tabular-nums">
                      <strong
                        className={
                          "block whitespace-nowrap text-base font-bold " +
                          (ready ? "text-emerald-600 dark:text-emerald-400" : "")
                        }
                      >
                        {dollars(worker.amount + worker.weeklyAmount)}
                      </strong>
                      {worker.weeklyAmount > 0 && (
                        <span className="mt-1 block text-[10px] font-medium text-amber-600 dark:text-amber-400">
                          {worker.weeklyProjected
                            ? "Projected · finish week and approve before payment"
                            : "Weekly approved · pay in the section below"}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
          </tbody>
          {visibleWorkers.length > 0 && !loading && (
            <ProductionBonusWeeklySheetSection
              dates={dates}
              dayTotals={dayTotals}
              displayedTotal={displayedTotal}
              includesWeekly={includesWeekly}
              t={t}
              totalExtra={totalExtra}
              totalProduced={totalProduced}
              totalTarget={totalTarget}
            />
          )}
        </table>
      </div>
    </section>
  );
}
