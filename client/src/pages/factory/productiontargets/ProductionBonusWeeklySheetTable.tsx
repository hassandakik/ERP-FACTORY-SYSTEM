// The desktop bonus sheet: workers down, days across. Linked workers share one name cell, one total cell and,
// when they stand next to each other, one cell per day.
import { BarChart3, UsersRound } from "lucide-react";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import {
  dayLabel,
  dollars,
  legacyWeeklyHint,
  linkedDailyProgress,
  productionTeamPeriodTotals,
  type useProductionBonusWeeklySheetState,
} from "./ProductionBonusWeeklySheetLinkedDailyProgress";
import { ProductionBonusWeeklySheetTeamCell } from "./ProductionBonusWeeklySheetTeamCell";
import { BonusTotal, SheetTotal } from "./ProductionBonusWeeklySheetTotals";
import { ProductionBonusWeeklySheetDayCell } from "./ProductionBonusWeeklySheetDayCell";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

type SheetState = ReturnType<typeof useProductionBonusWeeklySheetState>;
type ProductionBonusWeeklySheetTableProps = Pick<
  SheetState,
  | "arrangedWorkers"
  | "dates"
  | "dayTotals"
  | "displayedTotal"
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
>;
type SheetRow = SheetState["arrangedWorkers"][number];
type SheetWorker = SheetRow["worker"];

/** One worker's day, and how many rows its cell covers (0 when a linked worker's cell already covers it). */
function dayCell(
  { arrangedWorkers, visibleWorkers }: Pick<SheetState, "arrangedWorkers" | "visibleWorkers">,
  worker: SheetWorker,
  index: number,
  date: string
) {
  const day = linkedDailyProgress(worker, visibleWorkers, date);
  const memberIndices =
    day?.linkedMemberIds.map((workerId) => arrangedWorkers.findIndex((entry) => entry.worker.workerId === workerId)) ??
    [];
  const orderedIndices = [...memberIndices].sort((left, right) => left - right);
  // A spanning cell must not cover unrelated category rows.
  // When members are not adjacent, show the same shared result in
  // their own cells rather than swallowing another worker's cell.
  const canSpan =
    orderedIndices.length > 1 &&
    orderedIndices.every((position, offset) => position >= 0 && position === orderedIndices[0] + offset);
  const covered = canSpan && index !== orderedIndices[0];
  return {
    day,
    span: covered ? 0 : canSpan ? orderedIndices.length : 1,
    memberIds: canSpan && day ? day.linkedMemberIds : [worker.workerId],
  };
}

/** What still needs attention on that day, for every worker the cell stands for. */
function dayIssue(visibleWorkers: SheetState["visibleWorkers"], memberIds: number[], date: string) {
  const issues = memberIds.flatMap((workerId) => {
    const member = visibleWorkers.find((entry) => entry.workerId === workerId);
    const entry = member?.days.find((value) => value.date === date);
    return entry?.issue && !legacyWeeklyHint(entry.issue) && entry.status !== "weekly" ? [entry.issue] : [];
  });
  return [...new Set(issues)].join(" · ");
}

const HEAD_CLASS = "sticky top-0 border-b bg-muted py-4 sm:h-auto";
const sharedByTeam = ({ members, first }: SheetRow) => (first ? members.length : 0);

/** One day: spanning cells for linked workers, one per worker otherwise. */
function dayColumn(
  props: ProductionBonusWeeklySheetTableProps,
  date: string,
  total: React.ReactNode
): DataTableColumn<SheetRow> {
  const { visibleWorkers } = props;
  return {
    id: date,
    header: dayLabel(date),
    align: "center",
    headerClassName: `${HEAD_CLASS} z-30 min-w-[152px] px-2`,
    className: "p-1.5 text-start text-sm sm:p-1.5",
    rowSpan: ({ worker }, index) => dayCell(props, worker, index, date).span,
    cellProps: ({ worker }, index) => {
      const { day } = dayCell(props, worker, index, date);
      return day && day.linkedMemberIds.length > 1
        ? { "data-testid": `linked-daily-cell-${date}-${worker.workerId}`, "data-linked-daily-target": "true" }
        : {};
    },
    cell: ({ worker }, index) => {
      const { day, span, memberIds } = dayCell(props, worker, index, date);
      const percent =
        day && day.target > 0 ? Math.min(100, Math.max(0, Math.round((day.produced / day.target) * 100))) : 0;
      return (
        <ProductionBonusWeeklySheetDayCell
          {...{ span, day, date, percent, memberIds, visibleWorkers }}
          achieved={Boolean(day && day.target > 0 && day.produced >= day.target)}
          issue={dayIssue(visibleWorkers, memberIds, date)}
          renderDayActions={props.renderDayActions}
        />
      );
    },
    footer: total,
    footerClassName: "px-3 py-4 text-sm",
  };
}

function useSheetColumns(props: ProductionBonusWeeklySheetTableProps): DataTableColumn<SheetRow>[] {
  const { dates, dayTotals, loading, t, visibleWorkers } = props;
  // The totals row belongs to a filled sheet only.
  const totals = (content: React.ReactNode) => (visibleWorkers.length > 0 && !loading ? content : undefined);
  return [
    {
      id: "worker",
      header: t("worker"),
      headerClassName: `${HEAD_CLASS} start-0 z-40 min-w-[240px] px-4 sm:px-5`,
      className:
        "sticky start-0 z-10 bg-card px-2 py-2 text-sm font-normal align-top group-hover:bg-muted sm:px-3 sm:py-2",
      rowHeader: true,
      rowSpan: sharedByTeam,
      cell: ({ members }, index) => (
        <ProductionBonusWeeklySheetTeamCell
          members={members}
          manualMode={props.manualMode}
          manuallyPaidIds={props.manuallyPaidIds}
          t={t}
          selected={props.selected}
          onToggle={props.onToggle}
          index={index}
          manualAmounts={props.manualAmounts}
          onAmountChange={props.onAmountChange}
        />
      ),
      footer: totals(t("total")),
      footerClassName: "sticky start-0 z-10 bg-muted px-4 py-4 text-sm sm:px-4",
    },
    ...dates.map((date, position) => dayColumn(props, date, totals(dayTotals[position]))),
    {
      id: "sheetTotal",
      header: t("sheetTotal"),
      align: "end",
      headerClassName: `${HEAD_CLASS} z-30 min-w-[205px] px-3`,
      className: "p-1.5 text-start text-sm sm:p-1.5",
      rowSpan: sharedByTeam,
      cellProps: ({ worker, members }) =>
        members.length > 1 ? { "data-testid": `linked-period-total-${worker.workerId}` } : {},
      cell: ({ worker, members }) =>
        members.length > 1 ? <TeamPeriodTotal members={members} t={t} /> : <WorkerPeriodTotal worker={worker} t={t} />,
      footer: totals(<SheetTotal {...props} />),
      footerClassName: "px-3 py-3 text-sm",
    },
    {
      id: "bonus",
      header: t("bonus"),
      align: "end",
      headerClassName: `${HEAD_CLASS} z-30 min-w-[150px] px-3`,
      className: "p-2 text-sm tabular-nums sm:p-2",
      cell: ({ worker }) => <WorkerBonus worker={worker} />,
      footer: totals(<BonusTotal {...props} />),
      footerClassName: "px-3 py-3 text-sm",
    },
  ];
}

export function ProductionBonusWeeklySheetTable(props: ProductionBonusWeeklySheetTableProps) {
  const { arrangedWorkers, loading, t } = props;
  const { t: mt } = useModuleTranslation(factoryProductionCatalog);
  return (
    <DataTable
      columns={useSheetColumns(props)}
      rows={arrangedWorkers}
      rowKey={({ worker }) => worker.workerId}
      rowProps={() => ({ className: "group hover:bg-muted/20" })}
      loading={loading}
      loadingMessage={t("loading")}
      emptyMessage={t("noRows")}
      mobileLayout="scroll"
      scrollLabel={mt("factory-production.dailyProductionTable")}
      className="min-w-max border-separate border-spacing-0"
      wrapperClassName="max-h-[75vh] overflow-auto overscroll-contain rounded-none border-0"
    />
  );
}

function TeamPeriodTotal({ members, t }: { members: SheetWorker[]; t: SheetState["t"] }) {
  const { t: mt, tNode: mtNode } = useModuleTranslation(factoryProductionCatalog);
  const teamPeriod = productionTeamPeriodTotals(members);
  return (
    <div
      className="flex h-full min-h-[76px] flex-col justify-center rounded-xl border border-brand/30 bg-brand/[0.08] px-3 py-3"
      style={{ minHeight: members.length * 80 - 4 }}
    >
      <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-brand-soft-foreground">
        <UsersRound className="h-4 w-4" aria-hidden="true" />
        {mtNode("factory-production.linkedTeamTotalWorkers", { count: members.length })}
      </div>
      <strong className="block text-end text-2xl font-bold tabular-nums">{teamPeriod.produced}</strong>
      <span className="block text-end text-xs text-muted-foreground">
        {t("target")}: {teamPeriod.target} · +{teamPeriod.extra} {t("extra")}
      </span>
      <div
        className="mt-3 h-2.5 overflow-hidden rounded-full bg-brand/15"
        role="progressbar"
        aria-label={mt("factory-production.linkedTeamPeriodTarget")}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={teamPeriod.percent}
      >
        <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${teamPeriod.percent}%` }} />
      </div>
    </div>
  );
}

function WorkerPeriodTotal({ worker, t }: { worker: SheetWorker; t: SheetState["t"] }) {
  const made = worker.days.reduce((sum, day) => sum + day.produced, 0);
  const target = worker.days.reduce((sum, day) => sum + day.target, 0);
  const achieved = target > 0 && made >= target;
  return (
    <div
      className={
        "flex min-h-[76px] items-center gap-2 rounded-xl border px-3 py-2.5 " +
        (achieved ? "border-success-soft-border bg-success-soft" : "border-border/60 bg-muted/35")
      }
    >
      <span
        className={
          "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg " +
          (achieved ? "bg-success-soft text-success-soft-foreground" : "bg-muted text-muted-foreground")
        }
      >
        <BarChart3 className="h-5 w-5" aria-hidden="true" />
      </span>
      <div className="text-end">
        <strong className="block text-xl font-bold tabular-nums">{made}</strong>
        <span className="break-words text-xs text-muted-foreground">
          {t("target")}: {target} · +{worker.extra} {t("extra")}
        </span>
      </div>
    </div>
  );
}

function WorkerBonus({ worker }: { worker: SheetWorker }) {
  const { t: mt } = useModuleTranslation(factoryProductionCatalog);
  return (
    <>
      <strong
        className={
          "block whitespace-nowrap text-base font-bold " + (worker.readyDays > 0 ? "text-success-soft-foreground" : "")
        }
      >
        {dollars(worker.amount + worker.weeklyAmount)}
      </strong>
      {worker.weeklyAmount > 0 && (
        <span className="mt-1 block text-xs font-medium text-warning-soft-foreground">
          {worker.weeklyProjected
            ? mt("factory-production.projectedFinishWeekAnd")
            : mt("factory-production.weeklyApprovedPayIn")}
        </span>
      )}
    </>
  );
}
