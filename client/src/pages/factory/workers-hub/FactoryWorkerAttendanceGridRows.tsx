// Extracted from ./FactoryWorkerAttendanceGrid.tsx: the worker rows and the daily total row of the attendance grid.
import type { Dispatch, KeyboardEvent, SetStateAction } from "react";
import { cn } from "@/lib/utils";
import { StatusPill } from "../factoryworkerattendancereport/components/StatusPill";
import { attendanceToday } from "../factoryattendance/attendanceEditPolicy";
import type {
  AttendanceFilter,
  AttendanceReportData,
  WorkerReportRow,
} from "@/pages/factory/factoryworkerattendancereport/types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";

export interface AttendanceCellEditing {
  effectiveStatus: (worker: WorkerReportRow, date: string) => string | undefined;
  filter: AttendanceFilter;
  editMode: boolean;
  cycleCell: (workerId: number, date: string, currentStatus?: string) => void;
  pending: Record<string, string | undefined>;
  setPending: Dispatch<SetStateAction<Record<string, string | undefined>>>;
  flushPending: (newPending: Record<string, string | undefined>) => void;
}

/** Alternating row background shared by the row and its sticky cells. */
const stripeClass = (idx: number) =>
  idx % 2 === 0
    ? "bg-white dark:bg-[hsl(var(--factory-hue)_56%_11%)]"
    : "bg-slate-50/70 dark:bg-[hsl(var(--factory-hue)_52%_13%)]";

const pctClass = (pct: number | null) =>
  pct === null
    ? "text-muted-foreground"
    : pct >= 90
      ? "text-success-soft-foreground"
      : pct >= 75
        ? "text-warning-soft-foreground"
        : "text-destructive-soft-foreground";

/** Keyboard shortcuts that set a cell's status directly ("" clears it). */
const KEY_STATUS = new Map<string, string>([
  ["p", "Present"],
  ["P", "Present"],
  ["a", "Absent"],
  ["A", "Absent"],
  ["l", "Leave"],
  ["L", "Leave"],
  ["h", "Half Day"],
  ["H", "Half Day"],
  ["Delete", ""],
  ["Backspace", ""],
]);

function AttendanceStatusCell({
  worker,
  date,
  isWeekend,
  editing,
}: {
  worker: WorkerReportRow;
  date: string;
  isWeekend: boolean;
  editing: AttendanceCellEditing;
}) {
  const { effectiveStatus, filter, editMode, cycleCell, pending, setPending, flushPending } = editing;
  const status = effectiveStatus(worker, date);
  const editable = editMode && worker.active !== false && date <= attendanceToday();
  const onKeyDown = (e: KeyboardEvent) => {
    const setStatus = (val: string) => {
      e.preventDefault();
      const key = `${worker.id}|${date}`;
      const newP = { ...pending, [key]: val };
      setPending(newP);
      flushPending(newP);
    };
    const shortcut = KEY_STATUS.get(e.key);
    if (shortcut !== undefined) setStatus(shortcut);
    else if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      cycleCell(worker.id, date, status);
    }
  };
  return (
    <td
      className={cn(
        "w-8 border-e border-border px-0 py-2 text-center dark:border-[hsl(var(--factory-hue)_37%_23%)]",
        isWeekend ? "bg-amber-50/40 dark:bg-amber-900/5" : ""
      )}
      data-testid={`cell-${worker.id}-${date}`}
    >
      <div className="flex items-center justify-center">
        <StatusPill
          status={status}
          absentsOnly={filter === "absent"}
          editable={editable}
          onClick={editable ? () => cycleCell(worker.id, date, status) : undefined}
          onKeyDown={editable ? onKeyDown : undefined}
        />
      </div>
    </td>
  );
}

export function AttendanceWorkerRow({
  worker,
  idx,
  dates,
  editing,
}: {
  worker: WorkerReportRow;
  idx: number;
  dates: AttendanceReportData["dates"];
  editing: AttendanceCellEditing;
}) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <tr
      className={cn(
        "border-b border-border transition-colors hover:bg-blue-50/70 dark:border-[hsl(var(--factory-hue)_37%_23%)] dark:hover:bg-[hsl(var(--factory-hue)_54%_22%)]",
        stripeClass(idx)
      )}
      data-testid={`row-worker-${worker.id}`}
    >
      <td
        className={cn(
          "sticky start-0 z-10 border-e border-border px-3 py-2 font-mono text-muted-foreground dark:border-[hsl(var(--factory-hue)_37%_23%)]",
          stripeClass(idx)
        )}
      >
        {worker.employeeCode || "—"}
      </td>
      <td
        className={cn(
          "sticky start-[88px] z-10 whitespace-nowrap border-e border-border px-3 py-2 font-semibold dark:border-[hsl(var(--factory-hue)_37%_23%)]",
          stripeClass(idx)
        )}
      >
        <span className="truncate block max-w-[180px]" title={worker.fullName}>
          {worker.fullName}
        </span>
        {worker.active === false && (
          <span className="mt-0.5 inline-block rounded border border-warning-soft-border bg-warning-soft px-1.5 py-0.5 text-[10px] font-medium text-warning-soft-foreground">
            {t("factory-staff.inactive")}
          </span>
        )}
      </td>

      {dates.map(({ date, isWeekend }) => (
        <AttendanceStatusCell key={date} worker={worker} date={date} isWeekend={isWeekend} editing={editing} />
      ))}

      {/* Present count */}
      <td className="border-e border-border px-2 py-2 text-center font-bold tabular-nums text-success-soft-foreground dark:border-[hsl(var(--factory-hue)_37%_23%)]">
        {worker.presentCount}
      </td>
      {/* Absent count */}
      <td className="border-e border-border px-2 py-2 text-center font-bold tabular-nums text-destructive-soft-foreground dark:border-[hsl(var(--factory-hue)_37%_23%)]">
        {worker.absentCount}
      </td>
      {/* Attendance % */}
      <td className={cn("px-2 py-2 text-center font-bold tabular-nums", pctClass(worker.attendancePct))}>
        {worker.attendancePct !== null ? `${worker.attendancePct}%` : "—"}
      </td>
    </tr>
  );
}

function DailyTotalCell({ ds }: { ds: { present: number; absent: number } }) {
  return (
    <td className="sticky bottom-0 z-20 w-8 border-e border-t-2 border-blue-200 bg-blue-50 px-0 py-2 text-center align-top dark:border-blue-900/70 dark:bg-[hsl(var(--factory-hue)_54%_20%)] print:static print:bg-muted">
      {ds.present > 0 && (
        <div className="text-[11px] font-semibold text-success-soft-foreground leading-tight">{ds.present}</div>
      )}
      {ds.absent > 0 && (
        <div className="text-[11px] font-semibold text-destructive-soft-foreground leading-tight">{ds.absent}</div>
      )}
      {ds.present === 0 && ds.absent === 0 && <span className="text-muted-foreground/30 text-[11px]">—</span>}
    </td>
  );
}

/* ── Daily summary row ────────────────────────────────────── */
export function AttendanceDailyTotalRow({
  data,
  overallPct,
}: {
  data: AttendanceReportData;
  overallPct: number | null;
}) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <tr className="border-t-2 border-blue-200 bg-blue-50 font-semibold dark:border-blue-900/70 dark:bg-[hsl(var(--factory-hue)_54%_20%)] print:bg-muted">
      <td className="sticky bottom-0 start-0 z-30 border-e border-t-2 border-blue-200 bg-blue-50 px-2 py-2 text-[11px] text-muted-foreground dark:border-blue-900/70 dark:bg-[hsl(var(--factory-hue)_54%_20%)] print:static print:bg-muted" />
      <td className="sticky bottom-0 start-[88px] z-30 whitespace-nowrap border-e border-t-2 border-blue-200 bg-blue-50 px-3 py-2 text-[11px] text-muted-foreground dark:border-blue-900/70 dark:bg-[hsl(var(--factory-hue)_54%_20%)] print:static print:bg-muted">
        {t("factory-staff.dailyTotal")}
      </td>
      {data.dates.map(({ date }) => (
        <DailyTotalCell key={date} ds={data.dailySummary[date] || { present: 0, absent: 0 }} />
      ))}
      <td className="sticky bottom-0 z-20 border-e border-t-2 border-blue-200 bg-blue-50 dark:border-blue-900/70 dark:bg-[hsl(var(--factory-hue)_54%_20%)] print:static" />
      <td className="sticky bottom-0 z-20 border-e border-t-2 border-blue-200 bg-blue-50 dark:border-blue-900/70 dark:bg-[hsl(var(--factory-hue)_54%_20%)] print:static" />
      <td className="sticky bottom-0 z-20 border-t-2 border-blue-200 bg-blue-50 px-2 py-2 text-center text-muted-foreground dark:border-blue-900/70 dark:bg-[hsl(var(--factory-hue)_54%_20%)] print:static">
        {overallPct !== null ? `${overallPct}%` : "—"}
      </td>
    </tr>
  );
}
