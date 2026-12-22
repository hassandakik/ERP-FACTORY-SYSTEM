import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { RowsExportMenu, useCanExportExcel } from "@/components/export/RowsExportMenu";
import { formatZonedClock } from "@/lib/format";
import type { MachineAttendanceRow } from "@shared/factoryMachineAttendanceContract";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { displayHours, evidence, exportColumns, machineStatus, printRows } from "./machineAttendanceExport";
import { personKindLabel, statusLabel } from "./machineAttendanceLabels";
import { MachineScanDetail } from "./MachineScanDetail";

const PAGE_SIZE = 50;

type SelectionProps = {
  selected: Record<number, string>;
  onSelect: (row: MachineAttendanceRow, checked: boolean) => void;
  disabled: boolean;
};
type Props = SelectionProps & { rows: MachineAttendanceRow[]; from: string; to: string };

function useAttendanceColumns(
  { selected, onSelect, disabled }: SelectionProps,
  toggleDetail: (row: MachineAttendanceRow) => void
): DataTableColumn<MachineAttendanceRow>[] {
  const { t } = useModuleTranslation(factoryCatalog);
  return [
    {
      id: "review",
      header: t("factory.machineAttendanceTable.review"),
      cell: (row) =>
        row.approval ? (
          t("factory.machineAttendance.approved")
        ) : (
          <Checkbox
            aria-label={t("factory.machineAttendance.selectDay", { name: row.name, date: row.date })}
            checked={selected[row.id] === row.fingerprint}
            disabled={disabled || !row.canApprove}
            onCheckedChange={(value) => onSelect(row, value === true)}
          />
        ),
    },
    {
      id: "person",
      header: t("factory.machineAttendanceTable.datePerson"),
      phone: "title",
      cell: (row) => (
        <>
          {row.date}
          <br />
          <span className="font-medium">{row.name}</span>
          <br />
          {row.code ?? row.personId} · {personKindLabel(row.kind, t)}
        </>
      ),
    },
    {
      id: "location",
      header: t("factory.machineAttendanceTable.locationShift"),
      cell: (row) => (
        <>
          {row.location}
          <br />
          {row.shiftName}
        </>
      ),
    },
    {
      id: "status",
      header: t("factory.machineAttendanceTable.statusOfficial"),
      cell: (row) => {
        const attention = row.changedAfterApproval || (!row.canApprove && !row.approval);
        return (
          <>
            <span className={attention ? "text-warning-soft-foreground" : "font-medium"}>
              {statusLabel(machineStatus(row), t)}
            </span>
            <br />
            {row.officialStatus ? statusLabel(row.officialStatus, t) : t("factory.machineAttendance.notSaved")}
          </>
        );
      },
    },
    {
      id: "clock",
      header: t("factory.machineAttendanceTable.inOutLocal"),
      cell: (row) => (
        <>
          {formatZonedClock(evidence(row).clockIn, row.timezone)}
          <br />
          {formatZonedClock(evidence(row).clockOut, row.timezone)}
        </>
      ),
    },
    {
      id: "hours",
      header: t("factory.machineAttendanceTable.workedRegularH"),
      cell: (row) => displayHours(evidence(row).workedMinutes) + " / " + displayHours(evidence(row).regularMinutes),
    },
    {
      id: "overtime",
      header: t("factory.machineAttendanceTable.overtimeH"),
      cell: (row) => displayHours(evidence(row).overtimeMinutes),
    },
    {
      id: "lateEarly",
      header: t("factory.machineAttendanceTable.lateEarlyMin"),
      cell: (row) => (evidence(row).lateMinutes ?? "—") + " / " + (evidence(row).earlyMinutes ?? "—"),
    },
    {
      id: "break",
      header: t("factory.machineAttendanceTable.breakMin"),
      value: (row) => evidence(row).breakMinutes,
    },
    {
      id: "details",
      header: t("factory.machineAttendanceTable.details"),
      phone: "actions",
      cell: (row) => (
        <Button variant="outline" size="sm" onClick={() => toggleDetail(row)}>
          {t("factory.machineAttendanceTable.scans", { count: row.calculation.scans.length })}
        </Button>
      ),
    },
  ];
}

export function MachineAttendanceTable({ rows, from, to, selected, onSelect, disabled }: Props) {
  const { t } = useModuleTranslation(factoryCatalog);
  const [detail, setDetail] = useState<number | null>(null);
  const [page, setPage] = useState(0);
  const access = useCanExportExcel("factory.payroll");
  const columns = useAttendanceColumns({ selected, onSelect, disabled }, (row) =>
    setDetail(detail === row.id ? null : row.id)
  );
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const shownPage = Math.min(page, pageCount - 1);
  const detailRow = rows.find((row) => row.id === detail);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <RowsExportMenu
          title={t("factory.machineAttendanceTable.factoryMachineAttendance")}
          rows={rows}
          columns={exportColumns}
          resource="factory.payroll"
          period={{ from, to }}
          disabled={disabled || !rows.length}
        />
        {access.allowed && (
          <Button
            variant="outline"
            size="sm"
            disabled={disabled || !rows.length}
            onClick={() => printRows(rows, from, to)}
          >
            {t("factory.machineAttendanceTable.printSavePdf")}
          </Button>
        )}
      </div>
      <DataTable
        columns={columns}
        rows={rows.slice(shownPage * PAGE_SIZE, (shownPage + 1) * PAGE_SIZE)}
        rowKey={(row) => row.id}
        maxHeight="65vh"
        emptyMessage={t("factory.machineAttendanceTable.noScheduledPersonnelMatchTheseFilters")}
        aria-label={t("factory.machineAttendanceTable.factoryMachineAttendance")}
      />
      <div className="flex items-center gap-2 text-sm">
        <Button size="sm" variant="outline" disabled={shownPage === 0} onClick={() => setPage(shownPage - 1)}>
          {t("factory.machineAttendanceTable.previous")}
        </Button>
        <span>
          {t("factory.machineAttendanceTable.pageOfDays", { value: shownPage + 1, pageCount, count: rows.length })}
        </span>
        <Button
          size="sm"
          variant="outline"
          disabled={shownPage + 1 >= pageCount}
          onClick={() => setPage(shownPage + 1)}
        >
          {t("factory.machineAttendanceTable.next")}
        </Button>
      </div>
      {detailRow && <MachineScanDetail row={detailRow} onClose={() => setDetail(null)} />}
    </div>
  );
}
