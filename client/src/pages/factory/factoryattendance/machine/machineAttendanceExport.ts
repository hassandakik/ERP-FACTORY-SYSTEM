/** Row readings shared by the attendance table, its Excel export and its print-out. */
import type { RowsExportColumn } from "@/components/export/RowsExportMenu";
import { formatZonedClock } from "@/lib/format";
import { printDocument } from "@/lib/printDocument";
import type { MachineAttendanceRow } from "@shared/factoryMachineAttendanceContract";
import { CHANGED_AFTER_APPROVAL } from "./machineAttendanceLabels";
import { escapeHtml } from "@shared/escapeHtml";
import { factoryStaffText } from "@/i18n/catalog/factory-staff";

export function machineStatus(row: MachineAttendanceRow): string {
  return row.changedAfterApproval ? CHANGED_AFTER_APPROVAL : (row.approval?.status ?? row.calculation.status);
}
const toHours = (minutes: number | null) => (minutes === null ? null : minutes / 60);
export const displayHours = (minutes: number | null) => toHours(minutes)?.toFixed(2) ?? "—";
export function evidence(row: MachineAttendanceRow) {
  return row.approval && !row.changedAfterApproval ? row.approval.calculation : row.calculation;
}
export const exportColumns: RowsExportColumn<MachineAttendanceRow>[] = [
  {
    get header() {
      return factoryStaffText("factory-staff.date2");
    },
    value: (row) => row.date,
    type: "text",
  },
  {
    get header() {
      return factoryStaffText("factory-staff.name");
    },
    value: (row) => row.name,
    type: "text",
  },
  {
    get header() {
      return factoryStaffText("factory-staff.code");
    },
    value: (row) => row.code,
    type: "text",
  },
  {
    get header() {
      return factoryStaffText("factory-staff.type");
    },
    value: (row) => row.kind,
    type: "text",
  },
  {
    get header() {
      return factoryStaffText("factory-staff.location");
    },
    value: (row) => row.location,
    type: "text",
  },
  {
    get header() {
      return factoryStaffText("factory-staff.shift");
    },
    value: (row) => row.shiftName,
    type: "text",
  },
  {
    get header() {
      return factoryStaffText("factory-staff.status");
    },
    value: machineStatus,
    type: "text",
  },
  {
    get header() {
      return factoryStaffText("factory-staff.officialStatus");
    },
    value: (row) => row.officialStatus,
    type: "text",
  },
  {
    get header() {
      return factoryStaffText("factory-staff.inLocal");
    },
    value: (row) => formatZonedClock(evidence(row).clockIn, row.timezone),
    type: "text",
  },
  {
    get header() {
      return factoryStaffText("factory-staff.outLocal");
    },
    value: (row) => formatZonedClock(evidence(row).clockOut, row.timezone),
    type: "text",
  },
  {
    get header() {
      return factoryStaffText("factory-staff.timezone");
    },
    value: (row) => row.timezone,
    type: "text",
  },
  {
    get header() {
      return factoryStaffText("factory-staff.workedHours");
    },
    value: (row) => toHours(evidence(row).workedMinutes),
    type: "number",
  },
  {
    get header() {
      return factoryStaffText("factory-staff.regularHours");
    },
    value: (row) => toHours(evidence(row).regularMinutes),
    type: "number",
  },
  {
    get header() {
      return factoryStaffText("factory-staff.overtimeHours");
    },
    value: (row) => toHours(evidence(row).overtimeMinutes),
    type: "number",
  },
  {
    get header() {
      return factoryStaffText("factory-staff.lateMinutes");
    },
    value: (row) => evidence(row).lateMinutes,
    type: "number",
  },
  {
    get header() {
      return factoryStaffText("factory-staff.earlyDepartureMinutes");
    },
    value: (row) => evidence(row).earlyMinutes,
    type: "number",
  },
  {
    get header() {
      return factoryStaffText("factory-staff.breakMinutes");
    },
    value: (row) => evidence(row).breakMinutes,
    type: "number",
  },
  {
    get header() {
      return factoryStaffText("factory-staff.review");
    },
    value: (row) =>
      row.approval ? factoryStaffText("factory-staff.approved") : factoryStaffText("factory-staff.provisional"),
    type: "text",
  },
  {
    get header() {
      return factoryStaffText("factory-staff.hourlyBaseEstimateUsd");
    },
    value: (row) => row.hourlyEstimate,
    type: "number",
  },
  {
    get header() {
      return factoryStaffText("factory-staff.dailyBaseEstimateUsd");
    },
    value: (row) => row.dailyEstimate,
    type: "number",
  },
  {
    get header() {
      return factoryStaffText("factory-staff.overtimeEstimateUsd");
    },
    value: (row) => row.overtimeEstimate,
    type: "number",
  },
  {
    get header() {
      return factoryStaffText("factory-staff.issues");
    },
    value: (row) => row.calculation.issues.join("; "),
    type: "text",
  },
];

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
