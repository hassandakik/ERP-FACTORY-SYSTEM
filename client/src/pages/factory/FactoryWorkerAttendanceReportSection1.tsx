// Extracted from ./FactoryWorkerAttendanceReport.tsx
import { cn } from "@/lib/utils";
import { StatusPill } from "./factoryworkerattendancereport/components/StatusPill";
import { attendanceToday } from "./factoryattendance/attendanceEditPolicy";
import type { AttendanceReportData } from "@/pages/factory/factoryworkerattendancereport/types";
import type { WorkerReportRow } from "@/pages/factory/factoryworkerattendancereport/types";
import type { AttendanceFilter } from "@/pages/factory/factoryworkerattendancereport/types";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";

export function FactoryWorkerAttendanceReportSection1({
  data,
  filteredWorkers,
  effectiveStatus,
  filter,
  editMode,
  cycleCell,
  pending,
  setPending,
  flushPending,
  overallPct,
}: {
  data: AttendanceReportData;
  filteredWorkers: WorkerReportRow[];
  effectiveStatus: (worker: WorkerReportRow, date: string) => string | undefined;
  filter: AttendanceFilter;
  editMode: boolean;
  cycleCell: (workerId: number, date: string, currentStatus?: string) => void;
  pending: Record<string, string | undefined>;
  setPending: Dispatch<SetStateAction<Record<string, string | undefined>>>;
  flushPending: (newPending: Record<string, string | undefined>) => void;
  overallPct: number | null;
}) {
  return (
    <div className="max-h-[min(70dvh,760px)] overflow-auto overscroll-contain rounded-2xl border border-slate-200 bg-white shadow-[0_10px_30px_rgba(15,23,42,0.06)] dark:border-blue-900/70 dark:bg-[hsl(var(--factory-hue)_56%_11%)] dark:shadow-[0_16px_32px_rgba(0,0,0,0.2)] print:max-h-none print:overflow-visible print:rounded-none print:border-0 print:bg-white print:shadow-none">
      <table className="w-full min-w-max border-separate border-spacing-0 text-xs print:text-[11px]">
        <thead>
          <tr className="bg-slate-100 text-slate-700 dark:bg-[hsl(var(--factory-hue)_52%_19%)] dark:text-slate-200 print:bg-gray-100 print:text-black">
            <th className="sticky left-0 top-0 z-30 min-w-[88px] whitespace-nowrap border-b border-r border-slate-200 bg-slate-100 px-3 py-3 text-left font-semibold dark:border-[hsl(var(--factory-hue)_38%_27%)] dark:bg-[hsl(var(--factory-hue)_52%_19%)] print:bg-gray-100">
              Code
            </th>
            <th className="sticky left-[88px] top-0 z-30 min-w-[160px] whitespace-nowrap border-b border-r border-slate-200 bg-slate-100 px-3 py-3 text-left font-semibold dark:border-[hsl(var(--factory-hue)_38%_27%)] dark:bg-[hsl(var(--factory-hue)_52%_19%)] print:bg-gray-100">
              Worker
            </th>
            {data.dates.map(({ date, label, abbr, isWeekend }) => (
              <th
                key={date}
                className={cn(
                  "sticky top-0 z-20 w-8 min-w-[32px] border-b border-r border-slate-200 px-0 py-2 text-center font-semibold dark:border-[hsl(var(--factory-hue)_38%_27%)]",
                  isWeekend
                    ? "bg-amber-50/80 text-amber-600 dark:bg-[#3d301f] dark:text-amber-300"
                    : "bg-slate-100 dark:bg-[hsl(var(--factory-hue)_52%_19%)]"
                )}
              >
                <div className="flex flex-col items-center gap-0 leading-tight">
                  <span className="text-[11px] text-muted-foreground font-normal">{abbr}</span>
                  <span className="text-[11px] font-semibold">{label}</span>
                </div>
              </th>
            ))}
            <th className="sticky top-0 z-20 min-w-[52px] whitespace-nowrap border-b border-r border-slate-200 bg-slate-100 px-2 py-3 text-center font-bold text-emerald-700 dark:border-[hsl(var(--factory-hue)_38%_27%)] dark:bg-[hsl(var(--factory-hue)_52%_19%)] dark:text-emerald-300 print:bg-gray-100">
              P
            </th>
            <th className="sticky top-0 z-20 min-w-[52px] whitespace-nowrap border-b border-r border-slate-200 bg-slate-100 px-2 py-3 text-center font-bold text-red-500 dark:border-[hsl(var(--factory-hue)_38%_27%)] dark:bg-[hsl(var(--factory-hue)_52%_19%)] dark:text-red-400 print:bg-gray-100">
              A
            </th>
            <th className="sticky top-0 z-20 min-w-[52px] whitespace-nowrap border-b border-slate-200 bg-slate-100 px-2 py-3 text-center font-bold dark:border-[hsl(var(--factory-hue)_38%_27%)] dark:bg-[hsl(var(--factory-hue)_52%_19%)] print:bg-gray-100">
              %
            </th>
          </tr>
        </thead>

        <tbody>
          {filteredWorkers.map((worker, idx) => (
            <tr
              key={worker.id}
              className={cn(
                "border-b border-slate-100 transition-colors hover:bg-blue-50/70 dark:border-[hsl(var(--factory-hue)_37%_23%)] dark:hover:bg-[hsl(var(--factory-hue)_54%_22%)]",
                idx % 2 === 0
                  ? "bg-white dark:bg-[hsl(var(--factory-hue)_56%_11%)]"
                  : "bg-slate-50/70 dark:bg-[hsl(var(--factory-hue)_52%_13%)]"
              )}
              data-testid={`row-worker-${worker.id}`}
            >
              <td
                className={cn(
                  "sticky left-0 z-10 border-r border-slate-100 px-3 py-2 font-mono text-muted-foreground dark:border-[hsl(var(--factory-hue)_37%_23%)]",
                  idx % 2 === 0
                    ? "bg-white dark:bg-[hsl(var(--factory-hue)_56%_11%)]"
                    : "bg-slate-50/70 dark:bg-[hsl(var(--factory-hue)_52%_13%)]"
                )}
              >
                {worker.employeeCode || "—"}
              </td>
              <td
                className={cn(
                  "sticky left-[88px] z-10 whitespace-nowrap border-r border-slate-100 px-3 py-2 font-semibold dark:border-[hsl(var(--factory-hue)_37%_23%)]",
                  idx % 2 === 0
                    ? "bg-white dark:bg-[hsl(var(--factory-hue)_56%_11%)]"
                    : "bg-slate-50/70 dark:bg-[hsl(var(--factory-hue)_52%_13%)]"
                )}
              >
                <span className="truncate block max-w-[180px]" title={worker.fullName}>
                  {worker.fullName}
                </span>
                {worker.active === false && (
                  <span className="mt-0.5 inline-block rounded border border-amber-400/40 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300">
                    Inactive
                  </span>
                )}
              </td>

              {data.dates.map(({ date, isWeekend }) => {
                const status = effectiveStatus(worker, date);
                return (
                  <td
                    key={date}
                    className={cn(
                      "w-8 border-r border-slate-100 px-0 py-2 text-center dark:border-[hsl(var(--factory-hue)_37%_23%)]",
                      isWeekend ? "bg-amber-50/40 dark:bg-amber-900/5" : ""
                    )}
                    data-testid={`cell-${worker.id}-${date}`}
                  >
                    <div className="flex items-center justify-center">
                      <StatusPill
                        status={status}
                        absentsOnly={filter === "absent"}
                        editable={editMode && worker.active !== false && date <= attendanceToday()}
                        onClick={
                          editMode && worker.active !== false && date <= attendanceToday()
                            ? () => cycleCell(worker.id, date, status)
                            : undefined
                        }
                        onKeyDown={
                          editMode && worker.active !== false && date <= attendanceToday()
                            ? (e) => {
                                const setStatus = (val: string) => {
                                  e.preventDefault();
                                  const key = `${worker.id}|${date}`;
                                  const newP = { ...pending, [key]: val };
                                  setPending(newP);
                                  flushPending(newP);
                                };
                                if (e.key === "p" || e.key === "P") setStatus("Present");
                                else if (e.key === "a" || e.key === "A") setStatus("Absent");
                                else if (e.key === "l" || e.key === "L") setStatus("Leave");
                                else if (e.key === "h" || e.key === "H") setStatus("Half Day");
                                else if (e.key === "Delete" || e.key === "Backspace") setStatus("");
                                else if (e.key === " " || e.key === "Enter") {
                                  e.preventDefault();
                                  cycleCell(worker.id, date, status);
                                }
                              }
                            : undefined
                        }
                      />
                    </div>
                  </td>
                );
              })}

              {/* Present count */}
              <td className="border-r border-slate-100 px-2 py-2 text-center font-bold tabular-nums text-emerald-700 dark:border-[hsl(var(--factory-hue)_37%_23%)] dark:text-emerald-400">
                {worker.presentCount}
              </td>
              {/* Absent count */}
              <td className="border-r border-slate-100 px-2 py-2 text-center font-bold tabular-nums text-red-500 dark:border-[hsl(var(--factory-hue)_37%_23%)] dark:text-red-400">
                {worker.absentCount}
              </td>
              {/* Attendance % */}
              <td
                className={cn(
                  "px-2 py-2 text-center font-bold tabular-nums",
                  worker.attendancePct === null
                    ? "text-muted-foreground"
                    : worker.attendancePct >= 90
                      ? "text-emerald-700 dark:text-emerald-400"
                      : worker.attendancePct >= 75
                        ? "text-amber-600 dark:text-amber-400"
                        : "text-red-500 dark:text-red-400"
                )}
              >
                {worker.attendancePct !== null ? `${worker.attendancePct}%` : "—"}
              </td>
            </tr>
          ))}

          {/* ── Daily summary row ────────────────────────────────────── */}
          <tr className="border-t-2 border-blue-200 bg-blue-50 font-semibold dark:border-blue-900/70 dark:bg-[hsl(var(--factory-hue)_54%_20%)] print:bg-gray-100">
            <td className="sticky bottom-0 left-0 z-30 border-r border-t-2 border-blue-200 bg-blue-50 px-2 py-2 text-[11px] text-muted-foreground dark:border-blue-900/70 dark:bg-[hsl(var(--factory-hue)_54%_20%)] print:static print:bg-gray-100" />
            <td className="sticky bottom-0 left-[88px] z-30 whitespace-nowrap border-r border-t-2 border-blue-200 bg-blue-50 px-3 py-2 text-[11px] text-muted-foreground dark:border-blue-900/70 dark:bg-[hsl(var(--factory-hue)_54%_20%)] print:static print:bg-gray-100">
              Daily Total
            </td>
            {data.dates.map(({ date }) => {
              const ds = data.dailySummary[date] || { present: 0, absent: 0 };
              return (
                <td
                  key={date}
                  className="sticky bottom-0 z-20 w-8 border-r border-t-2 border-blue-200 bg-blue-50 px-0 py-2 text-center align-top dark:border-blue-900/70 dark:bg-[hsl(var(--factory-hue)_54%_20%)] print:static print:bg-gray-100"
                >
                  {ds.present > 0 && (
                    <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 leading-tight">
                      {ds.present}
                    </div>
                  )}
                  {ds.absent > 0 && (
                    <div className="text-[11px] font-semibold text-red-500 dark:text-red-400 leading-tight">
                      {ds.absent}
                    </div>
                  )}
                  {ds.present === 0 && ds.absent === 0 && (
                    <span className="text-muted-foreground/30 text-[11px]">—</span>
                  )}
                </td>
              );
            })}
            <td className="sticky bottom-0 z-20 border-r border-t-2 border-blue-200 bg-blue-50 dark:border-blue-900/70 dark:bg-[hsl(var(--factory-hue)_54%_20%)] print:static" />
            <td className="sticky bottom-0 z-20 border-r border-t-2 border-blue-200 bg-blue-50 dark:border-blue-900/70 dark:bg-[hsl(var(--factory-hue)_54%_20%)] print:static" />
            <td className="sticky bottom-0 z-20 border-t-2 border-blue-200 bg-blue-50 px-2 py-2 text-center text-muted-foreground dark:border-blue-900/70 dark:bg-[hsl(var(--factory-hue)_54%_20%)] print:static">
              {overallPct !== null ? `${overallPct}%` : "—"}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}
