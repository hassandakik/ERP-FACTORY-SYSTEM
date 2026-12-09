// Extracted from ./FactoryWorkerAttendanceReport.tsx
import { cn } from "@/lib/utils";
import { AttendanceDailyTotalRow, AttendanceWorkerRow } from "./FactoryWorkerAttendanceGridRows";
import type { AttendanceReportData } from "@/pages/factory/factoryworkerattendancereport/types";
import type { WorkerReportRow } from "@/pages/factory/factoryworkerattendancereport/types";
import type { AttendanceFilter } from "@/pages/factory/factoryworkerattendancereport/types";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";

export function FactoryWorkerAttendanceGrid({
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
  const editing = { effectiveStatus, filter, editMode, cycleCell, pending, setPending, flushPending };
  return (
    <div className="max-h-[min(70dvh,760px)] overflow-auto overscroll-contain rounded-2xl border border-slate-200 bg-white shadow-[0_10px_30px_rgba(15,23,42,0.06)] dark:border-blue-900/70 dark:bg-[hsl(var(--factory-hue)_56%_11%)] dark:shadow-[0_16px_32px_rgba(0,0,0,0.2)] print:max-h-none print:overflow-visible print:rounded-none print:border-0 print:bg-white print:shadow-none">
      <table className="w-full min-w-max border-separate border-spacing-0 text-xs print:text-[11px]">
        <thead>
          <tr className="bg-slate-100 text-slate-700 dark:bg-[hsl(var(--factory-hue)_52%_19%)] dark:text-slate-200 print:bg-gray-100 print:text-black">
            <th className="sticky start-0 top-0 z-30 min-w-[88px] whitespace-nowrap border-b border-e border-slate-200 bg-slate-100 px-3 py-3 text-start font-semibold dark:border-[hsl(var(--factory-hue)_38%_27%)] dark:bg-[hsl(var(--factory-hue)_52%_19%)] print:bg-gray-100">
              Code
            </th>
            <th className="sticky start-[88px] top-0 z-30 min-w-[160px] whitespace-nowrap border-b border-e border-slate-200 bg-slate-100 px-3 py-3 text-start font-semibold dark:border-[hsl(var(--factory-hue)_38%_27%)] dark:bg-[hsl(var(--factory-hue)_52%_19%)] print:bg-gray-100">
              Worker
            </th>
            {data.dates.map(({ date, label, abbr, isWeekend }) => (
              <th
                key={date}
                className={cn(
                  "sticky top-0 z-20 w-8 min-w-[32px] border-b border-e border-slate-200 px-0 py-2 text-center font-semibold dark:border-[hsl(var(--factory-hue)_38%_27%)]",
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
            <th className="sticky top-0 z-20 min-w-[52px] whitespace-nowrap border-b border-e border-slate-200 bg-slate-100 px-2 py-3 text-center font-bold text-emerald-700 dark:border-[hsl(var(--factory-hue)_38%_27%)] dark:bg-[hsl(var(--factory-hue)_52%_19%)] dark:text-emerald-300 print:bg-gray-100">
              P
            </th>
            <th className="sticky top-0 z-20 min-w-[52px] whitespace-nowrap border-b border-e border-slate-200 bg-slate-100 px-2 py-3 text-center font-bold text-red-500 dark:border-[hsl(var(--factory-hue)_38%_27%)] dark:bg-[hsl(var(--factory-hue)_52%_19%)] dark:text-red-400 print:bg-gray-100">
              A
            </th>
            <th className="sticky top-0 z-20 min-w-[52px] whitespace-nowrap border-b border-slate-200 bg-slate-100 px-2 py-3 text-center font-bold dark:border-[hsl(var(--factory-hue)_38%_27%)] dark:bg-[hsl(var(--factory-hue)_52%_19%)] print:bg-gray-100">
              %
            </th>
          </tr>
        </thead>

        <tbody>
          {filteredWorkers.map((worker, idx) => (
            <AttendanceWorkerRow key={worker.id} worker={worker} idx={idx} dates={data.dates} editing={editing} />
          ))}

          <AttendanceDailyTotalRow data={data} overallPct={overallPct} />
        </tbody>
      </table>
    </div>
  );
}
