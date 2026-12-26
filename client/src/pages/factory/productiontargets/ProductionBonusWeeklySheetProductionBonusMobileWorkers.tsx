// Extracted from ./ProductionBonusWeeklySheet.tsx to keep that module under the source-size cap.
import { UserRound, UsersRound } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { NumericInput } from "@/components/ui/numeric-input";
import {
  avatarStyles,
  dayLabel,
  dollars,
  legacyWeeklyHint,
  linkedDailyProgress,
  productionTeamPeriodTotals,
  useProductionBonusWeeklySheetState,
} from "./ProductionBonusWeeklySheetLinkedDailyProgress";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";
export { ProductionBonusWeeklySheetHeader } from "./ProductionBonusWeeklySheetHeader";

export function ProductionBonusWeeklySheetProductionBonusMobileWorkers({
  arrangedWorkers,
  dates,
  displayedTotal,
  dt,
  includesWeekly,
  loading,
  manualAmounts,
  manualMode,
  manuallyPaidIds,
  onAmountChange,
  onToggle,
  renderDayActions,
  selected,
  t,
  totalExtra,
  totalProduced,
  totalTarget,
  visibleWorkers,
}: Pick<
  ReturnType<typeof useProductionBonusWeeklySheetState>,
  | "arrangedWorkers"
  | "dates"
  | "displayedTotal"
  | "dt"
  | "includesWeekly"
  | "loading"
  | "manualAmounts"
  | "manualMode"
  | "manuallyPaidIds"
  | "onAmountChange"
  | "onToggle"
  | "renderDayActions"
  | "selected"
  | "t"
  | "totalExtra"
  | "totalProduced"
  | "totalTarget"
  | "visibleWorkers"
>) {
  const { t: mt, tNode: mtNode } = useModuleTranslation(factoryProductionCatalog);
  return (
    <div className="space-y-3 p-3 md:hidden phone-land:block" data-testid="production-bonus-mobile-workers">
      {loading ? (
        <p className="rounded-xl border p-6 text-center text-sm text-muted-foreground">{t("loading")}</p>
      ) : null}
      {!loading && !arrangedWorkers.length ? (
        <p className="rounded-xl border p-6 text-center text-sm text-muted-foreground">{t("noRows")}</p>
      ) : null}
      {!loading &&
        arrangedWorkers.map(({ worker, members, first }, index) => {
          const summarizeProduction = () => {
            const paidManually = manualMode && manuallyPaidIds.includes(worker.workerId);
            const eligible = !paidManually && (manualMode || worker.readyDays > 0);
            const made = worker.days.reduce((total, day) => total + day.produced, 0);
            return { made, eligible, paidManually };
          };
          const { made, eligible, paidManually } = summarizeProduction();
          const workerStatus = () => {
            if (paidManually) return dt("manualPaid");
            if (manualMode) return dt("manualPayment");
            if (worker.paidDays) return t("paidStatus");
            if (worker.readyDays) return t("ready");
            if (worker.weeklyProjected) return dt("bonusProjected");
            if (worker.weeklyApproved) return dt("bonusApproved");
            if (worker.needsSetup) return t("needsSetup");
            return t("sheetNoExtra");
          };
          const target = worker.days.reduce((total, day) => total + day.target, 0);
          const achieved = meetsTarget(target, made);
          const teamLead = members[0];
          const teamPeriod = productionTeamPeriodTotals(members);
          return (
            <article
              key={worker.workerId}
              className={
                "min-w-0 rounded-xl border bg-card p-3 shadow-sm " + (members.length > 1 ? "border-violet-500/40" : "")
              }
              data-testid={`bonus-mobile-worker-${worker.workerId}`}
            >
              {members.length > 1 && (
                <div
                  className="mb-3 flex flex-wrap items-center gap-1.5 text-xs font-medium text-violet-600 dark:text-violet-300"
                  data-linked-workers="true"
                >
                  <UsersRound className="h-4 w-4" aria-hidden="true" />
                  {worker.workerId === teamLead.workerId
                    ? `${dt("linkedTeam")} · ${members.length} ${t("worker")}`
                    : `${dt("linkedTo")} ${teamLead.workerName}`}
                </div>
              )}
              {first && members.length > 1 && (
                <div
                  className="mb-3 rounded-lg border border-violet-500/30 bg-violet-500/[0.07] p-3"
                  data-testid={`linked-mobile-period-total-${worker.workerId}`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-semibold text-violet-700 dark:text-violet-300">
                    <span>{mt("factory-production.linkedTeamPeriodTotal")}</span>
                    <span>{mtNode("factory-production.workers", { count: members.length })}</span>
                  </div>
                  <TargetExtraSection teamPeriod={teamPeriod} />
                  <div
                    className="mt-2 h-2 overflow-hidden rounded-full bg-violet-500/15"
                    role="progressbar"
                    aria-label={mt("factory-production.linkedTeamPeriodTarget")}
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
              )}
              <div className="flex min-w-0 items-start gap-3">
                <Checkbox
                  checked={selected.includes(worker.workerId)}
                  disabled={!eligible}
                  aria-label={t("selectBonus") + " " + worker.workerName}
                  onCheckedChange={(checked) => onToggle(worker.workerId, checked === true)}
                />
                <span
                  className={
                    "flex h-9 w-9 shrink-0 items-center justify-center rounded-full " +
                    avatarStyles[index % avatarStyles.length]
                  }
                >
                  <UserRound className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <button
                    type="button"
                    disabled={!eligible}
                    onClick={() => onToggle(worker.workerId, !selected.includes(worker.workerId))}
                    aria-label={t("select") + " " + worker.workerName}
                    className="break-words text-start text-sm font-semibold disabled:cursor-not-allowed"
                  >
                    {worker.workerName}
                  </button>
                  <p className="mt-1 text-xs text-muted-foreground">{workerStatus()}</p>
                </div>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-1.5 rounded-lg bg-muted/30 p-2 text-center text-xs tabular-nums [&>div]:min-w-0 [&_strong]:break-words">
                <div>
                  <span className="block text-muted-foreground">{dt("produced")}</span>
                  <strong className="text-base">{made}</strong>
                </div>
                <div>
                  <span className="block text-muted-foreground">{t("target")}</span>
                  <strong className="text-base">{target}</strong>
                </div>
                <div>
                  <span className="block text-muted-foreground">{t("extra")}</span>
                  <strong className={extraColor(worker)}>{worker.extra}</strong>
                </div>
              </div>
              <p className={"mt-2 text-sm font-semibold tabular-nums " + targetColor(achieved)}>
                {t("bonus")}: {dollars(worker.amount + worker.weeklyAmount)}
              </p>
              {worker.weeklyAmount > 0 && (
                <p className="mt-1 text-xs text-warning-soft-foreground">
                  {dt(worker.weeklyProjected ? "projectedPayHint" : "weeklyApprovedPay")}
                </p>
              )}
              {manualMode && selected.includes(worker.workerId) && !paidManually && (
                <label className="mt-3 block text-sm font-medium">
                  {dt("manualBonusUsd")}
                  <NumericInput
                    min="0.01"
                    max="1000000"
                    step="0.01"
                    inputMode="decimal"
                    value={manualAmounts[worker.workerId] ?? ""}
                    onChange={(event) => onAmountChange?.(worker.workerId, event.target.value)}
                    aria-label={dt("manualBonusUsd") + ": " + worker.workerName}
                    className="mt-1 h-11 w-full text-base tabular-nums"
                    data-testid={`bonus-mobile-amount-${worker.workerId}`}
                  />
                </label>
              )}
              <details className="mt-3 rounded-lg border bg-muted/20">
                <summary className="min-h-11 cursor-pointer px-3 py-3 text-sm font-medium">
                  {dt("dailyProduction")} · {dates.length} {dt("workdays")}
                </summary>
                <div className="space-y-2 border-t p-2">
                  {dates.map((date) => {
                    const day = linkedDailyProgress(worker, visibleWorkers, date);
                    const met = Boolean(day && day.target > 0 && day.produced >= day.target);
                    return (
                      <div key={date} className="min-w-0 rounded-lg border bg-background p-3 text-sm">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <span className="font-medium">{dayLabel(date)}</span>
                          <strong className={met ? "text-success-soft-foreground" : ""}>
                            {day ? `${day.produced} / ${day.target}` : "—"}
                            {met ? " ✓" : ""}
                          </strong>
                        </div>
                        {day?.category ? (
                          <p className="mt-1 break-words text-muted-foreground">{day.category}</p>
                        ) : null}
                        {day && day.linkedMemberIds.length > 1 && (
                          <p className="mt-1 text-xs font-semibold text-violet-600 dark:text-violet-300">
                            {mtNode("factory-production.sharedDailyTargetWorkers", {
                              count: day.linkedMemberIds.length,
                            })}
                          </p>
                        )}
                        {day?.issue && !legacyWeeklyHint(day.issue) && day.status !== "weekly" ? (
                          <p className="mt-2 break-words rounded-md border border-warning-soft-border bg-warning-soft px-2 py-1.5 text-xs text-warning-soft-foreground">
                            {day.issue}
                          </p>
                        ) : null}
                        {day ? renderDayActions?.(worker.workerId, date) : null}
                      </div>
                    );
                  })}
                </div>
              </details>
            </article>
          );
        })}
      {!loading && visibleWorkers.length > 0 && (
        <MobileBonusSummary {...{ totalProduced, totalTarget, totalExtra, displayedTotal, includesWeekly, t, dt }} />
      )}
    </div>
  );
}

function meetsTarget(target: number, made: number) {
  return target > 0 && made >= target;
}

function extraColor(worker: { extra: number }) {
  return worker.extra > 0 ? "text-success-soft-foreground" : "";
}

function targetColor(achieved: boolean) {
  return achieved ? "text-success-soft-foreground" : "";
}

function MobileBonusSummary({
  totalProduced,
  totalTarget,
  totalExtra,
  displayedTotal,
  includesWeekly,
  t,
  dt,
}: Pick<
  ReturnType<typeof useProductionBonusWeeklySheetState>,
  "totalProduced" | "totalTarget" | "totalExtra" | "displayedTotal" | "includesWeekly" | "t" | "dt"
>) {
  return (
    <div className="rounded-xl border bg-muted/40 p-3 text-sm" data-testid="bonus-mobile-summary">
      <div className="flex flex-wrap justify-between gap-2">
        <span>{t("sheetTotal")}</span>
        <strong>
          {totalProduced} / {totalTarget}
        </strong>
      </div>
      <div className="mt-2 flex flex-wrap justify-between gap-2">
        <span>{t("extra")}</span>
        <strong>{totalExtra}</strong>
      </div>
      <div className="mt-2 flex flex-wrap justify-between gap-2 font-semibold">
        <span>{t("bonus")}</span>
        <strong>{dollars(displayedTotal)}</strong>
      </div>
      {includesWeekly && <p className="mt-2 text-xs text-muted-foreground">{dt("weeklyEstimateHint")}</p>}
    </div>
  );
}

function TargetExtraSection({
  teamPeriod,
}: {
  teamPeriod: { produced: number; target: number; extra: number; percent: number };
}) {
  const { tNode: mtNode } = useModuleTranslation(factoryProductionCatalog);
  return (
    <div className="mt-1 flex flex-wrap items-baseline justify-between gap-2 tabular-nums">
      <strong className="text-xl">{teamPeriod.produced}</strong>
      <span className="text-xs text-muted-foreground">
        {mtNode("factory-production.targetExtra", { target: teamPeriod.target, extra: teamPeriod.extra })}
      </span>
    </div>
  );
}
