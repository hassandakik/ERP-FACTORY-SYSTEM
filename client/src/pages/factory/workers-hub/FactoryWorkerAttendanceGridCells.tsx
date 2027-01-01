// What the cells of the attendance grid show: a worker, one day's status and one day's totals.
import type { Dispatch, KeyboardEvent, SetStateAction } from "react";
import { StatusPill } from "../factoryworkerattendancereport/components/StatusPill";
import { attendanceToday } from "../factoryattendance/attendanceEditPolicy";
import type { AttendanceFilter, WorkerReportRow } from "@/pages/factory/factoryworkerattendancereport/types";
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
export const stripeClass = (idx: number) =>
  idx % 2 === 0
    ? "bg-white dark:bg-[hsl(var(--factory-hue)_56%_11%)]"
    : "bg-muted/70 dark:bg-[hsl(var(--factory-hue)_52%_13%)]";

export const pctClass = (pct: number | null) =>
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

/** One worker's status on one day. In edit mode a click or a key changes it. */
export function AttendanceStatus({
  worker,
  date,
  editing,
}: {
  worker: WorkerReportRow;
  date: string;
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
    <div className="flex items-center justify-center">
      <StatusPill
        status={status}
        absentsOnly={filter === "absent"}
        editable={editable}
        onClick={editable ? () => cycleCell(worker.id, date, status) : undefined}
        onKeyDown={editable ? onKeyDown : undefined}
      />
    </div>
  );
}

export function AttendanceWorkerName({ worker }: { worker: WorkerReportRow }) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <>
      <span className="truncate block max-w-[180px]" title={worker.fullName}>
        {worker.fullName}
      </span>
      {worker.active === false && (
        <span className="mt-0.5 inline-block rounded border border-warning-soft-border bg-warning-soft px-1.5 py-0.5 text-[11px] font-medium text-warning-soft-foreground">
          {t("factory-staff.inactive")}
        </span>
      )}
    </>
  );
}

/** How many were present and absent on one day. */
export function AttendanceDayTotal({ present, absent }: { present: number; absent: number }) {
  if (present === 0 && absent === 0) return <span className="text-muted-foreground/30 text-[11px]">—</span>;
  return (
    <>
      {present > 0 && (
        <div className="text-[11px] font-semibold text-success-soft-foreground leading-tight">{present}</div>
      )}
      {absent > 0 && (
        <div className="text-[11px] font-semibold text-destructive-soft-foreground leading-tight">{absent}</div>
      )}
    </>
  );
}
