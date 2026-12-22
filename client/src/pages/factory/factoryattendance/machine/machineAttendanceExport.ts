/** Row readings shared by the attendance table, its Excel export and its print-out. */
import type { RowsExportColumn } from "@/components/export/RowsExportMenu";
import { formatZonedClock } from "@/lib/format";
import { printDocument } from "@/lib/printDocument";
import type { MachineAttendanceRow } from "@shared/factoryMachineAttendanceContract";
import { CHANGED_AFTER_APPROVAL } from "./machineAttendanceLabels";

export function machineStatus(row: MachineAttendanceRow): string {
  return row.changedAfterApproval ? CHANGED_AFTER_APPROVAL : (row.approval?.status ?? row.calculation.status);
}
const toHours = (minutes: number | null) => (minutes === null ? null : minutes / 60);
export const displayHours = (minutes: number | null) => toHours(minutes)?.toFixed(2) ?? "—";
export function evidence(row: MachineAttendanceRow) {
  return row.approval && !row.changedAfterApproval ? row.approval.calculation : row.calculation;
}
export const exportColumns: RowsExportColumn<MachineAttendanceRow>[] = [
  { header: "Date", value: (row) => row.date, type: "text" },
  { header: "Name", value: (row) => row.name, type: "text" },
  { header: "Code", value: (row) => row.code, type: "text" },
  { header: "Type", value: (row) => row.kind, type: "text" },
  { header: "Location", value: (row) => row.location, type: "text" },
  { header: "Shift", value: (row) => row.shiftName, type: "text" },
  { header: "Status", value: machineStatus, type: "text" },
  { header: "Official status", value: (row) => row.officialStatus, type: "text" },
  { header: "IN (local)", value: (row) => formatZonedClock(evidence(row).clockIn, row.timezone), type: "text" },
  { header: "OUT (local)", value: (row) => formatZonedClock(evidence(row).clockOut, row.timezone), type: "text" },
  { header: "Timezone", value: (row) => row.timezone, type: "text" },
  {
    header: "Worked hours",
    value: (row) => toHours(evidence(row).workedMinutes),
    type: "number",
  },
  {
    header: "Regular hours",
    value: (row) => toHours(evidence(row).regularMinutes),
    type: "number",
  },
  {
    header: "Overtime hours",
    value: (row) => toHours(evidence(row).overtimeMinutes),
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
export function printRows(rows: MachineAttendanceRow[], from: string, to: string) {
  const headings = exportColumns.slice(0, 18);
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
