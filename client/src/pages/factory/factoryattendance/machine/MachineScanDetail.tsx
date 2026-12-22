import { Button } from "@/components/ui/button";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import type { MachineAttendanceRow, MachinePunch } from "@shared/factoryMachineAttendanceContract";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { reasonLabel } from "./machineAttendanceLabels";

/** The original scans, estimates and open issues behind one attendance day. */
export function MachineScanDetail({ row, onClose }: { row: MachineAttendanceRow; onClose: () => void }) {
  const { t } = useModuleTranslation(factoryCatalog);
  const columns: DataTableColumn<MachinePunch>[] = [
    { id: "terminal", header: t("factory.machineAttendanceTable.terminal"), value: (scan) => scan.deviceId },
    { id: "localAt", header: t("factory.machineAttendanceTable.originalTime"), value: (scan) => scan.localAt },
    {
      id: "utc",
      header: "UTC",
      value: (scan) => scan.occurredAt ?? t("factory.machineAttendance.ambiguousTime"),
    },
    { id: "punch", header: t("factory.machineAttendanceTable.punch"), value: (scan) => scan.punchState },
    { id: "verification", header: t("factory.machineAttendanceTable.verification"), value: (scan) => scan.verifyMode },
  ];
  return (
    <div className="space-y-2 rounded-lg border p-3 text-sm">
      <div className="flex items-center justify-between">
        <p className="font-medium">
          {row.name} · {row.date}
        </p>
        <Button variant="ghost" size="sm" onClick={onClose}>
          {t("factory.machineAttendanceTable.close")}
        </Button>
      </div>
      <p>
        {t("factory.machineAttendanceTable.timezoneApprovedAt", {
          timezone: row.timezone,
          approvedAt: row.approval?.approvedAt ?? t("factory.machineAttendance.notApproved"),
        })}
      </p>
      <p>
        {t("factory.machineAttendanceTable.hourlyEstimateUsdDailyEstimateUsd", {
          hourlyEstimate: row.hourlyEstimate ?? "—",
          dailyEstimate: row.dailyEstimate ?? "—",
          overtimeEstimate: row.overtimeEstimate ?? "—",
        })}
      </p>
      {row.approvalBlock && <p className="text-muted-foreground">{reasonLabel(row.approvalBlock, t)}</p>}
      {row.calculation.issues.map((issue) => (
        <p key={issue} className="text-destructive">
          {reasonLabel(issue, t)}
        </p>
      ))}
      <DataTable
        columns={columns}
        rows={row.calculation.scans}
        rowKey={(scan) => scan.id}
        emptyMessage={t("factory.machineAttendance.noScans")}
        aria-label={t("factory.machineAttendance.scansOf", { name: row.name, date: row.date })}
      />
    </div>
  );
}
