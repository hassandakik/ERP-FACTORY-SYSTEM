import { labelSet } from "@/i18n/labelSet";
import { useMemo } from "react";
import { useCompany } from "@/contexts/CompanyContext";
import { defineLoadedTableColumns, useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import type { FactoryWorkerRecord } from "./useFactoryWorkersModel";
import { factoryStaffText } from "@/i18n/catalog/factory-staff";

type RosterFilterRow = {
  worker: FactoryWorkerRecord;
  rowNumber: number;
  due: number | undefined;
};

export const workerRosterFields = [
  "number",
  "worker",
  "position",
  "nationality",
  "location",
  "salary",
  "transport",
  "advance",
  "dueToday",
  "status",
] as const;
export type WorkerRosterField = (typeof workerRosterFields)[number];

export const workerRosterLabels: Record<WorkerRosterField, string> = labelSet(
  {
    number: "factory-staff.text",
    worker: "factory-staff.worker",
    position: "factory-staff.position",
    nationality: "factory-staff.nationality",
    location: "factory-staff.location",
    salary: "factory-staff.salary",
    transport: "factory-staff.transport",
    advance: "factory-staff.advance",
    dueToday: "factory-staff.dueToday",
    status: "factory-staff.status",
  },
  factoryStaffText
);

// Match the roster's visible blank cells; retain numeric values for sorting and conditions.
function numeric(value: string | number | null | undefined, positiveOnly = false): string | null {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) && (!positiveOnly || number > 0) ? String(number) : null;
}

const columns = defineLoadedTableColumns(
  workerRosterFields,
  workerRosterLabels,
  {
    number: "number",
    worker: "text",
    position: "text",
    nationality: "text",
    location: "text",
    salary: "number",
    transport: "number",
    advance: "number",
    dueToday: "number",
    status: "text",
  },
  {
    number: (row: RosterFilterRow) => String(row.rowNumber),
    worker: (row: RosterFilterRow) =>
      [row.worker.fullName, row.worker.employeeCode].filter(Boolean).join(" — ") || null,
    position: (row: RosterFilterRow) => row.worker.position || null,
    nationality: (row: RosterFilterRow) => row.worker.nationality || null,
    location: (row: RosterFilterRow) => row.worker.city || row.worker.country || null,
    salary: (row: RosterFilterRow) => numeric(row.worker.baseSalary),
    transport: (row: RosterFilterRow) => numeric(row.worker.transportAllowance, true),
    advance: (row: RosterFilterRow) => numeric(row.worker.pendingAdvanceBalance, true),
    dueToday: (row: RosterFilterRow) => numeric(row.due),
    status: (row: RosterFilterRow) =>
      row.worker.active ? factoryStaffText("factory-staff.active") : factoryStaffText("factory-staff.inactive"),
  }
);

export function useFactoryWorkersColumnMenus(
  workers: readonly FactoryWorkerRecord[],
  amountDue: Record<number, { net: number }>,
  rosterScope: string
) {
  const { selectedCompany } = useCompany();
  const rows = useMemo(
    () => workers.map((worker, index) => ({ worker, rowNumber: index + 1, due: amountDue[worker.id]?.net })),
    [workers, amountDue]
  );
  const columnMenus = useLoadedTableColumnMenus(
    rows,
    columns,
    JSON.stringify([selectedCompany?.id, rosterScope]),
    "worker-roster-column"
  );
  const filteredWorkers = useMemo(() => columnMenus.filteredRows.map((row) => row.worker), [columnMenus.filteredRows]);
  const rosterRowNumbers = useMemo(() => new Map(rows.map((row) => [row.worker.id, row.rowNumber])), [rows]);
  return { columnMenus, filteredWorkers, rosterRowNumbers };
}
