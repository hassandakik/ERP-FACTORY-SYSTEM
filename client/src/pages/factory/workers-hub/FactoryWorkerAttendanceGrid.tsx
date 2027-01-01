// Extracted from ./FactoryWorkerAttendanceReport.tsx
import { cn } from "@/lib/utils";
import {
  AttendanceDayTotal,
  AttendanceStatus,
  AttendanceWorkerName,
  pctClass,
  stripeClass,
} from "./FactoryWorkerAttendanceGridCells";
import type { AttendanceReportData } from "@/pages/factory/factoryworkerattendancereport/types";
import type { WorkerReportRow } from "@/pages/factory/factoryworkerattendancereport/types";
import type { AttendanceFilter } from "@/pages/factory/factoryworkerattendancereport/types";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";

interface AttendanceGridProps {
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
}

const HEAD_CLASS = "sticky top-0 whitespace-nowrap bg-muted sm:h-auto dark:bg-[hsl(var(--factory-hue)_52%_19%)]";
const COUNT_HEAD_CLASS = cn(HEAD_CLASS, "z-20 min-w-[52px] px-2 py-3 font-bold");
const COUNT_CLASS = "px-2 py-2 font-bold tabular-nums sm:py-2";
const TOTAL_CLASS =
  "sticky bottom-0 border-t-2 border-brand-soft-border bg-brand-soft px-2 py-2 dark:bg-[hsl(var(--factory-hue)_54%_20%)] print:static print:bg-muted";

function useAttendanceColumns({
  data,
  overallPct,
  ...editing
}: Omit<AttendanceGridProps, "filteredWorkers">): DataTableColumn<WorkerReportRow>[] {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return [
    {
      id: "code",
      header: t("factory-staff.code"),
      headerClassName: cn(HEAD_CLASS, "start-0 z-30 min-w-[88px] px-3 py-3"),
      className: (_, idx) =>
        cn("sticky start-0 z-10 px-3 py-2 font-mono text-muted-foreground sm:px-3 sm:py-2", stripeClass(idx)),
      cell: (worker) => worker.employeeCode || "—",
      footer: "",
      footerClassName: cn(TOTAL_CLASS, "start-0 z-30"),
    },
    {
      id: "worker",
      header: t("factory-staff.worker"),
      headerClassName: cn(HEAD_CLASS, "start-[88px] z-30 min-w-[160px] px-3 py-3"),
      className: (_, idx) =>
        cn("sticky start-[88px] z-10 whitespace-nowrap px-3 py-2 font-semibold sm:px-3 sm:py-2", stripeClass(idx)),
      cell: (worker) => <AttendanceWorkerName worker={worker} />,
      footer: t("factory-staff.dailyTotal"),
      footerClassName: cn(TOTAL_CLASS, "start-[88px] z-30 whitespace-nowrap text-[11px] text-muted-foreground"),
    },
    ...data.dates.map((day): DataTableColumn<WorkerReportRow> => ({
      id: day.date,
      header: <AttendanceDayHeading label={day.label} abbr={day.abbr} />,
      align: "center",
      headerClassName: cn(
        HEAD_CLASS,
        "z-20 w-8 min-w-[32px] px-0 py-2 sm:px-0",
        day.isWeekend && "bg-warning-soft/80 text-warning-soft-foreground dark:bg-card"
      ),
      className: cn("w-8 px-0 py-2 sm:px-0 sm:py-2", day.isWeekend && "bg-warning-soft/40"),
      cellProps: (worker) => ({ "data-testid": `cell-${worker.id}-${day.date}` }),
      cell: (worker) => <AttendanceStatus worker={worker} date={day.date} editing={editing} />,
      footer: <AttendanceDayTotal {...(data.dailySummary[day.date] || { present: 0, absent: 0 })} />,
      footerClassName: cn(TOTAL_CLASS, "z-20 w-8 px-0 align-top sm:px-0"),
    })),
    {
      id: "present",
      header: "P",
      align: "center",
      headerClassName: cn(COUNT_HEAD_CLASS, "text-success-soft-foreground"),
      className: `${COUNT_CLASS} text-success-soft-foreground`,
      cell: (worker) => worker.presentCount,
      footerClassName: TOTAL_CLASS,
    },
    {
      id: "absent",
      header: "A",
      align: "center",
      headerClassName: cn(COUNT_HEAD_CLASS, "text-destructive-soft-foreground"),
      className: `${COUNT_CLASS} text-destructive-soft-foreground`,
      cell: (worker) => worker.absentCount,
      footerClassName: TOTAL_CLASS,
    },
    {
      id: "percent",
      header: "%",
      align: "center",
      headerClassName: COUNT_HEAD_CLASS,
      className: (worker) => cn(COUNT_CLASS, pctClass(worker.attendancePct)),
      cell: (worker) => (worker.attendancePct !== null ? `${worker.attendancePct}%` : "—"),
      footer: overallPct !== null ? `${overallPct}%` : "—",
      footerClassName: cn(TOTAL_CLASS, "text-muted-foreground"),
    },
  ];
}

export function FactoryWorkerAttendanceGrid({ filteredWorkers, ...report }: AttendanceGridProps) {
  return (
    <DataTable
      columns={useAttendanceColumns(report)}
      rows={filteredWorkers}
      rowKey={(worker) => worker.id}
      rowProps={(worker, idx) => ({
        className: cn("hover:bg-brand-soft/70 dark:hover:bg-[hsl(var(--factory-hue)_54%_22%)]", stripeClass(idx)),
        "data-testid": `row-worker-${worker.id}`,
      })}
      emptyMessage=""
      footerWhenEmpty
      stickyFooter
      virtualize={false}
      mobileLayout="scroll"
      className="min-w-max border-separate border-spacing-0 text-xs print:text-[11px] print:[&_tfoot]:static print:[&_tfoot]:table-row-group"
      wrapperClassName="max-h-[min(70dvh,760px)] overflow-auto overscroll-contain rounded-2xl bg-card shadow-[0_10px_30px_rgba(15,23,42,0.06)] print:rounded-none print:border-0 print:shadow-none"
    />
  );
}

function AttendanceDayHeading({ label, abbr }: { label: React.ReactNode; abbr: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-0 leading-tight">
      <span className="text-[11px] text-muted-foreground font-normal">{abbr}</span>
      <span className="text-[11px] font-semibold">{label}</span>
    </div>
  );
}
