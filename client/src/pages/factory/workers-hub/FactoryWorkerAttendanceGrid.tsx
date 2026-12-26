// Extracted from ./FactoryWorkerAttendanceReport.tsx
import { cn } from "@/lib/utils";
import { AttendanceDailyTotalRow, AttendanceWorkerRow } from "./FactoryWorkerAttendanceGridRows";
import type { AttendanceReportData } from "@/pages/factory/factoryworkerattendancereport/types";
import type { WorkerReportRow } from "@/pages/factory/factoryworkerattendancereport/types";
import type { AttendanceFilter } from "@/pages/factory/factoryworkerattendancereport/types";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";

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
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const editing = { effectiveStatus, filter, editMode, cycleCell, pending, setPending, flushPending };
  return (
    <div className="max-h-[min(70dvh,760px)] overflow-auto overscroll-contain rounded-2xl border border-border bg-white shadow-[0_10px_30px_rgba(15,23,42,0.06)] dark:border-blue-900/70 dark:bg-[hsl(var(--factory-hue)_56%_11%)] dark:shadow-[0_16px_32px_rgba(0,0,0,0.2)] print:max-h-none print:overflow-visible print:rounded-none print:border-0 print:bg-white print:shadow-none">
      <table className="w-full min-w-max border-separate border-spacing-0 text-xs print:text-[11px]">
        <thead>
          <tr className="bg-muted text-foreground dark:bg-[hsl(var(--factory-hue)_52%_19%)] print:bg-muted print:text-black">
            <th className="sticky start-0 top-0 z-30 min-w-[88px] whitespace-nowrap border-b border-e border-border bg-muted px-3 py-3 text-start font-semibold dark:border-[hsl(var(--factory-hue)_38%_27%)] dark:bg-[hsl(var(--factory-hue)_52%_19%)] print:bg-muted">
              {t("factory-staff.code")}
            </th>
            <th className="sticky start-[88px] top-0 z-30 min-w-[160px] whitespace-nowrap border-b border-e border-border bg-muted px-3 py-3 text-start font-semibold dark:border-[hsl(var(--factory-hue)_38%_27%)] dark:bg-[hsl(var(--factory-hue)_52%_19%)] print:bg-muted">
              {t("factory-staff.worker")}
            </th>
            {data.dates.map(({ date, label, abbr, isWeekend }) => (
              <th
                key={date}
                className={cn(
                  "sticky top-0 z-20 w-8 min-w-[32px] border-b border-e border-border px-0 py-2 text-center font-semibold dark:border-[hsl(var(--factory-hue)_38%_27%)]",
                  isWeekend
                    ? "bg-amber-50/80 text-warning-soft-foreground dark:bg-card"
                    : "bg-muted dark:bg-[hsl(var(--factory-hue)_52%_19%)]"
                )}
              >
                <div className="flex flex-col items-center gap-0 leading-tight">
                  <span className="text-[11px] text-muted-foreground font-normal">{abbr}</span>
                  <span className="text-[11px] font-semibold">{label}</span>
                </div>
              </th>
            ))}
            <th className="sticky top-0 z-20 min-w-[52px] whitespace-nowrap border-b border-e border-border bg-muted px-2 py-3 text-center font-bold text-success-soft-foreground dark:border-[hsl(var(--factory-hue)_38%_27%)] dark:bg-[hsl(var(--factory-hue)_52%_19%)] print:bg-muted">
              P
            </th>
            <th className="sticky top-0 z-20 min-w-[52px] whitespace-nowrap border-b border-e border-border bg-muted px-2 py-3 text-center font-bold text-destructive-soft-foreground dark:border-[hsl(var(--factory-hue)_38%_27%)] dark:bg-[hsl(var(--factory-hue)_52%_19%)] print:bg-muted">
              A
            </th>
            <th className="sticky top-0 z-20 min-w-[52px] whitespace-nowrap border-b border-border bg-muted px-2 py-3 text-center font-bold dark:border-[hsl(var(--factory-hue)_38%_27%)] dark:bg-[hsl(var(--factory-hue)_52%_19%)] print:bg-muted">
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
