// Extracted from ./FactoryWorkersRosterTable.tsx: the columns of the roster table.
import { formatDayMonth } from "@/lib/format";
import { Info } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { PeopleRowActions, PersonNameCell, PersonStatusBadge, PEOPLE_TABLE_HEAD_CLASS } from "../people/PeopleRoster";
import type { useFactoryWorkersRosterPanelState } from "./useFactoryWorkersRosterPanelState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog, factoryStaffText } from "@/i18n/catalog/factory-staff";
import { type DataTableColumn } from "@/components/ui/data-table";
import { type WorkerRosterField } from "./useFactoryWorkersColumnMenus";

type PanelState = ReturnType<typeof useFactoryWorkersRosterPanelState>;
type RosterWorker = PanelState["filteredWorkers"][number];
type WorkerDue = NonNullable<PanelState["amountDue"][number]>;

function DueTodayBreakdown({ due }: { due: WorkerDue }) {
  const { t, tNode } = useModuleTranslation(factoryStaffCatalog);
  const fmt = useDisplayUsdFormatter();
  return (
    <PopoverContent aria-label={t("factory-staff.dueToday")} className="w-64 p-3 text-sm" align="end" side="left">
      <p className="font-semibold text-foreground mb-1">{t("factory-staff.dueToday")}</p>
      <p className="text-[11px] text-muted-foreground mb-3 leading-relaxed">
        {tNode("factory-staff.period3", {
          fmtDate: formatDayMonth(due.periodStart),
          fmtDate2: formatDayMonth(due.periodEnd),
        })}
        {due.lastPaidThrough && (
          <span className="block">
            {tNode("factory-staff.lastPaidThrough", { fmtDate: formatDayMonth(due.lastPaidThrough) })}
          </span>
        )}
      </p>
      <div className="space-y-1.5">
        <div className="flex justify-between">
          <span className="text-muted-foreground">{t("factory-staff.baseSalary2")}</span>
          <span className="font-mono">{fmt(due.base)}</span>
        </div>
        {due.transport > 0 && (
          <div className="flex justify-between">
            <span className="text-muted-foreground">{t("factory-staff.transport")}</span>
            <span className="font-mono">+{fmt(due.transport)}</span>
          </div>
        )}
        {due.attendanceRecorded && (
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>{t("factory-staff.paidDaysAbsentDays")}</span>
            <span className="font-mono">
              {due.presentDays} / {due.absenceDays}
            </span>
          </div>
        )}
        {due.pendingDeductions > 0 && (
          <div className="flex justify-between text-destructive-soft-foreground">
            <span>{t("factory-staff.otherDeductions")}</span>
            <span className="font-mono">−{fmt(due.pendingDeductions)}</span>
          </div>
        )}
        {due.advanceDeducted > 0 && (
          <div className="flex justify-between text-warning-soft-foreground">
            <span>{t("factory-staff.advanceDeducted")}</span>
            <span className="font-mono">−{fmt(due.advanceDeducted)}</span>
          </div>
        )}
        <div className="flex justify-between border-t pt-1.5 font-semibold">
          <span>{t("factory-staff.netDue")}</span>
          <span className={`font-mono ${due.net > 0 ? "text-success-soft-foreground" : "text-muted-foreground"}`}>
            {fmt(due.net)}
          </span>
        </div>
      </div>
      <p className="text-[11px] text-muted-foreground/50 mt-2 leading-relaxed">
        {due.attendanceRecorded
          ? t("factory-staff.payrollAttendanceAndDeductions")
          : t("factory-staff.payrollDefaultCalculationNo")}
      </p>
    </PopoverContent>
  );
}

function WorkerDueTodayValue({ due }: { due: PanelState["amountDue"][number] }) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const fmt = useDisplayUsdFormatter();
  if (!due) return <span className="text-muted-foreground/40">—</span>;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          className={[
            "flex items-center gap-1 ms-auto rounded-sm px-1.5 py-0.5 transition-colors",
            "hover:bg-muted/60 cursor-pointer select-none",
            due.net > 0 ? "text-success-soft-foreground" : "text-muted-foreground/50",
          ].join(" ")}
        >
          {due.net !== 0 ? fmt(due.net) : t("factory-staff.paidUp")}
          <Info className="h-3 w-3 opacity-50 shrink-0" />
        </button>
      </PopoverTrigger>
      <DueTodayBreakdown due={due} />
    </Popover>
  );
}

function WorkerDocsDot({ worker, docCount }: { worker: RosterWorker; docCount: number | undefined }) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <span
      className={`absolute bottom-0 end-0 h-2 w-2 rounded-full border-2 border-background ${(docCount ?? 0) > 0 ? "bg-success" : "bg-destructive"}`}
      title={
        (docCount ?? 0) > 0
          ? t("factory-staff.documentSUploaded", { docCount: String(docCount) })
          : t("factory-staff.noDocumentsUploaded")
      }
      data-testid={`dot-docs-${worker.id}`}
    />
  );
}

const missing = <span className="text-muted-foreground/40">—</span>;

type RosterHeading = Pick<DataTableColumn<RosterWorker>, "header" | "headerMenu">;

type RosterColumnContext = Pick<
  PanelState,
  | "amountDue"
  | "canChangeExistingRecords"
  | "docCounts"
  | "openEdit"
  | "openEndContract"
  | "reactivateMutation"
  | "rosterRowNumbers"
> & {
  t: typeof factoryStaffText;
  fmt: ReturnType<typeof useDisplayUsdFormatter>;
  heading: (field: WorkerRosterField) => RosterHeading;
};

function profileColumns({
  docCounts,
  heading,
  rosterRowNumbers,
}: RosterColumnContext): DataTableColumn<RosterWorker>[] {
  return [
    {
      id: "number",
      ...heading("number"),
      align: "center",
      phone: "hidden",
      headerClassName: `w-16 px-0 ${PEOPLE_TABLE_HEAD_CLASS}`,
      className: "py-3 ps-3 pe-1 text-xs text-muted-foreground font-mono tabular-nums",
      cell: (worker, index) => rosterRowNumbers.get(worker.id) ?? index + 1,
    },
    {
      id: "worker",
      ...heading("worker"),
      phone: "title",
      headerClassName: `w-[16%] ${PEOPLE_TABLE_HEAD_CLASS}`,
      className: "py-3",
      cell: (worker) => (
        <PersonNameCell
          name={worker.fullName}
          code={worker.employeeCode}
          photoUrl={worker.photoUrl}
          testIdSuffix={worker.id}
          badge={<WorkerDocsDot worker={worker} docCount={docCounts[worker.id]} />}
        />
      ),
    },
    {
      id: "position",
      ...heading("position"),
      headerClassName: `w-[16%] ${PEOPLE_TABLE_HEAD_CLASS}`,
      className: "py-3 text-sm text-muted-foreground truncate",
      cell: (worker) => worker.position || missing,
    },
    {
      id: "nationality",
      ...heading("nationality"),
      headerClassName: `w-[11%] ${PEOPLE_TABLE_HEAD_CLASS}`,
      className: "py-3 text-sm text-muted-foreground truncate",
      cell: (worker) => worker.nationality || missing,
    },
    {
      id: "location",
      ...heading("location"),
      headerClassName: `w-[11%] ${PEOPLE_TABLE_HEAD_CLASS}`,
      className: "py-3 text-sm text-muted-foreground truncate",
      cell: (worker) => worker.city || worker.country || missing,
    },
  ];
}

function payColumns({ amountDue, fmt, heading }: RosterColumnContext): DataTableColumn<RosterWorker>[] {
  return [
    {
      id: "salary",
      ...heading("salary"),
      numeric: true,
      headerClassName: `w-[10%] ${PEOPLE_TABLE_HEAD_CLASS}`,
      className: "py-3 font-mono text-sm text-muted-foreground",
      cell: (worker) => (worker.baseSalary ? fmt(parseFloat(worker.baseSalary), 0, 3) : missing),
    },
    {
      id: "transport",
      ...heading("transport"),
      numeric: true,
      headerClassName: `w-[8%] ${PEOPLE_TABLE_HEAD_CLASS}`,
      className: "py-3 font-mono text-sm text-muted-foreground",
      cell: (worker) => {
        const allowance = parseFloat(worker.transportAllowance || "0");
        return allowance > 0 ? fmt(allowance, 0, 3) : missing;
      },
    },
    {
      id: "advance",
      ...heading("advance"),
      numeric: true,
      headerClassName: `w-[8%] ${PEOPLE_TABLE_HEAD_CLASS}`,
      className: "py-3 font-mono text-sm",
      cell: (worker) => {
        const pending = parseFloat(worker.pendingAdvanceBalance || "0");
        return pending > 0 ? <span className="text-warning-soft-foreground">{fmt(pending, 0, 3)}</span> : missing;
      },
    },
    {
      id: "dueToday",
      ...heading("dueToday"),
      numeric: true,
      headerClassName: `w-[10%] ${PEOPLE_TABLE_HEAD_CLASS}`,
      className: "py-3 font-mono text-sm",
      cellProps: () => ({ onClick: (e) => e.stopPropagation() }),
      cell: (worker) => <WorkerDueTodayValue due={amountDue[worker.id]} />,
    },
  ];
}

function recordColumns(context: RosterColumnContext): DataTableColumn<RosterWorker>[] {
  const { t, canChangeExistingRecords, heading, openEdit, openEndContract, reactivateMutation } = context;
  return [
    {
      id: "status",
      ...heading("status"),
      headerClassName: `w-[100px] ${PEOPLE_TABLE_HEAD_CLASS}`,
      className: "py-3",
      cell: (worker) => <PersonStatusBadge active={worker.active} data-testid={`badge-status-${worker.id}`} />,
    },
    {
      id: "actions",
      header: "",
      label: t("factory-staff.workerActions"),
      phone: "actions",
      headerClassName: "w-[64px] py-2",
      className: "py-3",
      cell: (worker) => {
        if (!canChangeExistingRecords) return null;
        return (
          <PeopleRowActions
            active={worker.active}
            onEdit={() => openEdit(worker)}
            onEndContract={() => openEndContract(worker)}
            onReactivate={() => reactivateMutation.mutate(worker.id)}
            reactivating={reactivateMutation.isPending}
            testIdSuffix={{
              edit: `button-edit-worker-${worker.id}`,
              end: `button-end-contract-${worker.id}`,
              reactivate: `button-reactivate-${worker.id}`,
            }}
          />
        );
      },
    },
  ];
}

export function workerRosterColumns(context: RosterColumnContext): DataTableColumn<RosterWorker>[] {
  return [...profileColumns(context), ...payColumns(context), ...recordColumns(context)];
}
