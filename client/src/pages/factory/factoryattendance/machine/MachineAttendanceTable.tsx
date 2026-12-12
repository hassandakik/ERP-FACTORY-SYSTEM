import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { RowsExportMenu, useCanExportExcel, type RowsExportColumn } from "@/components/export/RowsExportMenu";
import { printDocument } from "@/lib/printDocument";
import type { MachineAttendanceRow } from "@shared/factoryMachineAttendanceContract";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";

export function machineStatus(row: MachineAttendanceRow) {
  return row.changedAfterApproval ? "Changed after approval" : (row.approval?.status ?? row.calculation.status);
}
function displayTime(value: string | null, zone: string) {
  return value
    ? new Intl.DateTimeFormat("en-GB", {
        timeZone: zone,
        hour: "2-digit",
        minute: "2-digit",
        day: "2-digit",
        month: "2-digit",
        hourCycle: "h23",
      }).format(new Date(value))
    : "—";
}
function displayHours(minutes: number | null) {
  return minutes === null ? "—" : (minutes / 60).toFixed(2);
}
function evidence(row: MachineAttendanceRow) {
  return row.approval && !row.changedAfterApproval ? row.approval.calculation : row.calculation;
}
const columns: RowsExportColumn<MachineAttendanceRow>[] = [
  { header: "Date", value: (row) => row.date, type: "text" },
  { header: "Name", value: (row) => row.name, type: "text" },
  { header: "Code", value: (row) => row.code, type: "text" },
  { header: "Type", value: (row) => row.kind, type: "text" },
  { header: "Location", value: (row) => row.location, type: "text" },
  { header: "Shift", value: (row) => row.shiftName, type: "text" },
  { header: "Status", value: machineStatus, type: "text" },
  { header: "Official status", value: (row) => row.officialStatus, type: "text" },
  { header: "IN (local)", value: (row) => displayTime(evidence(row).clockIn, row.timezone), type: "text" },
  { header: "OUT (local)", value: (row) => displayTime(evidence(row).clockOut, row.timezone), type: "text" },
  { header: "Timezone", value: (row) => row.timezone, type: "text" },
  {
    header: "Worked hours",
    value: (row) => (evidence(row).workedMinutes === null ? null : evidence(row).workedMinutes! / 60),
    type: "number",
  },
  {
    header: "Regular hours",
    value: (row) => (evidence(row).regularMinutes === null ? null : evidence(row).regularMinutes! / 60),
    type: "number",
  },
  {
    header: "Overtime hours",
    value: (row) => (evidence(row).overtimeMinutes === null ? null : evidence(row).overtimeMinutes! / 60),
    type: "number",
  },
  { header: "Late minutes", value: (row) => evidence(row).lateMinutes, type: "number" },
  { header: "Early departure (minutes)", value: (row) => evidence(row).earlyMinutes, type: "number" },
  { header: "Break minutes", value: (row) => evidence(row).breakMinutes, type: "number" },
  { header: "Review", value: (row) => (row.approval ? "Approved" : "Provisional"), type: "text" },
  { header: "Hourly base estimate (USD)", value: (row) => row.hourlyEstimate, type: "number" },
  { header: "Daily base estimate (USD)", value: (row) => row.dailyEstimate, type: "number" },
  { header: "Overtime estimate (USD)", value: (row) => row.overtimeEstimate, type: "number" },
  { header: "Issues", value: (row) => row.calculation.issues.join("; "), type: "text" },
];

function escapeHtml(value: unknown) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
function printRows(rows: MachineAttendanceRow[], from: string, to: string) {
  const headings = columns.slice(0, 18);
  const html =
    "<!doctype html><html><head><title>Machine attendance</title><style>" +
    "@page{size:A4 landscape;margin:9mm}body{font:10px Arial,sans-serif;color:#172033}table{border-collapse:collapse;width:100%}" +
    "th,td{border:1px solid #ddd;padding:4px;text-align:start}th{background:#eee}thead{display:table-header-group}tr{break-inside:avoid}" +
    "</style></head><body><h2>Factory Machine Attendance</h2><p>" +
    escapeHtml(from) +
    " to " +
    escapeHtml(to) +
    " · Approved and provisional rows are distinguished. Not a payroll posting.</p><table><thead><tr>" +
    headings.map((column) => "<th>" + escapeHtml(column.header) + "</th>").join("") +
    "</tr></thead><tbody>" +
    rows
      .map(
        (row) => "<tr>" + headings.map((column) => "<td>" + escapeHtml(column.value(row)) + "</td>").join("") + "</tr>"
      )
      .join("") +
    "</tbody></table></body></html>";
  printDocument(html);
}

type Props = {
  rows: MachineAttendanceRow[];
  from: string;
  to: string;
  selected: Record<number, string>;
  onSelect: (row: MachineAttendanceRow, checked: boolean) => void;
  disabled: boolean;
};
export function MachineAttendanceTable({ rows, from, to, selected, onSelect, disabled }: Props) {
  const { t, tNode } = useModuleTranslation(factoryCatalog);

  const [detail, setDetail] = useState<number | null>(null);
  const [page, setPage] = useState(0);
  const access = useCanExportExcel("factory.payroll");
  const pageCount = Math.max(1, Math.ceil(rows.length / 50));
  const shownPage = Math.min(page, pageCount - 1);
  const visible = rows.slice(shownPage * 50, (shownPage + 1) * 50);
  const detailRow = rows.find((row) => row.id === detail);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <RowsExportMenu
          title={t("factory.machineAttendanceTable.factoryMachineAttendance")}
          rows={rows}
          columns={columns}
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
      <Table mobileLayout="cards" maxHeight="65vh">
        <TableHeader>
          <TableRow>
            <TableHead>{t("factory.machineAttendanceTable.review")}</TableHead>
            <TableHead>{t("factory.machineAttendanceTable.datePerson")}</TableHead>
            <TableHead>{t("factory.machineAttendanceTable.locationShift")}</TableHead>
            <TableHead>{t("factory.machineAttendanceTable.statusOfficial")}</TableHead>
            <TableHead>{t("factory.machineAttendanceTable.inOutLocal")}</TableHead>
            <TableHead>{t("factory.machineAttendanceTable.workedRegularH")}</TableHead>
            <TableHead>{t("factory.machineAttendanceTable.overtimeH")}</TableHead>
            <TableHead>{t("factory.machineAttendanceTable.lateEarlyMin")}</TableHead>
            <TableHead>{t("factory.machineAttendanceTable.breakMin")}</TableHead>
            <TableHead>{t("factory.machineAttendanceTable.details")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {visible.map((row) => {
            const calc = evidence(row);
            return (
              <TableRow key={row.id}>
                <TableCell>
                  {row.approval ? (
                    "Approved"
                  ) : (
                    <Checkbox
                      aria-label={"Select " + row.name + " " + row.date}
                      checked={selected[row.id] === row.fingerprint}
                      disabled={disabled || !row.canApprove}
                      onCheckedChange={(value) => onSelect(row, value === true)}
                    />
                  )}
                </TableCell>
                <TableCell>
                  {row.date}
                  <br />
                  <span className="font-medium">{row.name}</span>
                  <br />
                  {row.code ?? row.personId} · {row.kind}
                </TableCell>
                <TableCell>
                  {row.location}
                  <br />
                  {row.shiftName}
                </TableCell>
                <TableCell>
                  <span
                    className={
                      row.changedAfterApproval || (!row.canApprove && !row.approval) ? "text-amber-600" : "font-medium"
                    }
                  >
                    {machineStatus(row)}
                  </span>
                  <br />
                  {row.officialStatus ?? "Not saved"}
                </TableCell>
                <TableCell>
                  {displayTime(calc.clockIn, row.timezone)}
                  <br />
                  {displayTime(calc.clockOut, row.timezone)}
                </TableCell>
                <TableCell>
                  {displayHours(calc.workedMinutes)} / {displayHours(calc.regularMinutes)}
                </TableCell>
                <TableCell>{displayHours(calc.overtimeMinutes)}</TableCell>
                <TableCell>
                  {calc.lateMinutes ?? "—"} / {calc.earlyMinutes ?? "—"}
                </TableCell>
                <TableCell>{calc.breakMinutes ?? "—"}</TableCell>
                <TableCell>
                  <Button variant="outline" size="sm" onClick={() => setDetail(detail === row.id ? null : row.id)}>
                    {tNode("factory.machineAttendanceTable.scans", { count: row.calculation.scans.length })}
                  </Button>
                </TableCell>
              </TableRow>
            );
          })}
          {!visible.length && (
            <TableRow>
              <TableCell colSpan={10}>
                {t("factory.machineAttendanceTable.noScheduledPersonnelMatchTheseFilters")}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
      <div className="flex items-center gap-2 text-sm">
        <Button size="sm" variant="outline" disabled={shownPage === 0} onClick={() => setPage(shownPage - 1)}>
          {t("factory.machineAttendanceTable.previous")}
        </Button>
        <span>
          {tNode("factory.machineAttendanceTable.pageOfDays", { value: shownPage + 1, pageCount, count: rows.length })}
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
      {detailRow && (
        <div className="space-y-2 rounded-lg border p-3 text-sm">
          <div className="flex items-center justify-between">
            <p className="font-medium">
              {detailRow.name} · {detailRow.date}
            </p>
            <Button variant="ghost" size="sm" onClick={() => setDetail(null)}>
              {t("factory.machineAttendanceTable.close")}
            </Button>
          </div>
          <p>
            {tNode("factory.machineAttendanceTable.timezoneApprovedAt", {
              timezone: detailRow.timezone,
              approvedAt: detailRow.approval?.approvedAt ?? "Not approved",
            })}
          </p>
          <p>
            {tNode("factory.machineAttendanceTable.hourlyEstimateUsdDailyEstimateUsd", {
              hourlyEstimate: detailRow.hourlyEstimate ?? "—",
              dailyEstimate: detailRow.dailyEstimate ?? "—",
              overtimeEstimate: detailRow.overtimeEstimate ?? "—",
            })}
          </p>
          {detailRow.approvalBlock && <p className="text-muted-foreground">{detailRow.approvalBlock}</p>}
          {detailRow.calculation.issues.map((issue) => (
            <p key={issue} className="text-destructive">
              {issue}
            </p>
          ))}
          <Table mobileLayout="cards">
            <TableHeader>
              <TableRow>
                <TableHead>{t("factory.machineAttendanceTable.terminal")}</TableHead>
                <TableHead>{t("factory.machineAttendanceTable.originalTime")}</TableHead>
                <TableHead>UTC</TableHead>
                <TableHead>{t("factory.machineAttendanceTable.punch")}</TableHead>
                <TableHead>{t("factory.machineAttendanceTable.verification")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {detailRow.calculation.scans.map((scan) => (
                <TableRow key={scan.id}>
                  <TableCell>{scan.deviceId}</TableCell>
                  <TableCell>{scan.localAt}</TableCell>
                  <TableCell>{scan.occurredAt ?? "Ambiguous"}</TableCell>
                  <TableCell>{scan.punchState}</TableCell>
                  <TableCell>{scan.verifyMode}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
