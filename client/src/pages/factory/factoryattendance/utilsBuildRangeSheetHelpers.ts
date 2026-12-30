import { PRINT, reportPrintCss } from "@shared/printStyles";
import { statusPillClass } from "@/lib/statusColors";
// Extracted from ./utilsBuildRangeSheet.tsx

export const STATUS_COLORS: Record<string, string> = {
  Present: statusPillClass("success"),
  Absent: statusPillClass("danger"),
  Late: statusPillClass("warning"),
  "Half Day": statusPillClass("info"),
  Leave: statusPillClass("accent"),
};

export // Format a Date as YYYY-MM-DD using local time (not UTC) to avoid
// timezone-shift bugs where toISOString() returns the previous day in UTC+ zones.
function localDateStr(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function todayStr() {
  return localDateStr(new Date());
}

export const LABELS = {
  en: {
    title: "Weekly Attendance Sheet",
    resultTitle: "Weekly Attendance Report",
    workerName: "Worker Name",
    notes: "Notes / Signature",
    preparedBy: "Prepared By",
    supervisor: "Supervisor",
    approvedBy: "Approved By",
    totalWorkers: "Total Workers",
    week: "Week",
    shift: "Shift",
    present: "P = Present",
    absent: "A = Absent",
    mark: "Mark P / A or \u2713 / \u2717 in each cell",
  },
  ar: {
    title: "\u0643\u0634\u0641 \u0627\u0644\u062D\u0636\u0648\u0631 \u0627\u0644\u0623\u0633\u0628\u0648\u0639\u064A",
    resultTitle:
      "\u062A\u0642\u0631\u064A\u0631 \u0627\u0644\u062D\u0636\u0648\u0631 \u0627\u0644\u0623\u0633\u0628\u0648\u0639\u064A",
    workerName: "\u0627\u0633\u0645 \u0627\u0644\u0639\u0627\u0645\u0644",
    notes: "\u0645\u0644\u0627\u062D\u0638\u0627\u062A / \u062A\u0648\u0642\u064A\u0639",
    preparedBy: "\u0623\u0639\u062F\u0647",
    supervisor: "\u0627\u0644\u0645\u0634\u0631\u0641",
    approvedBy: "\u0627\u0639\u062A\u0645\u062F\u0647",
    totalWorkers: "\u0645\u062C\u0645\u0648\u0639 \u0627\u0644\u0639\u0645\u0627\u0644",
    week: "\u0627\u0644\u0623\u0633\u0628\u0648\u0639",
    shift: "\u0627\u0644\u0648\u0631\u062F\u064A\u0629",
    present: "\u062D = \u062D\u0627\u0636\u0631",
    absent: "\u063A = \u063A\u0627\u0626\u0628",
    mark: "\u0636\u0639 \u062D / \u063A \u0623\u0648 \u2713 / \u2717 \u0641\u064A \u0643\u0644 \u062E\u0627\u0646\u0629",
  },
} as const;

export type AttendancePersonKind = "worker" | "employee";

export const WEEKLY_CSS = `
  ${reportPrintCss({ landscape: true, margin: "10mm 12mm", fontSize: "7.5pt" })}
  h1, .subtitle, .legend { text-align: center; }
  table { margin-top: 4px; table-layout: fixed; }
  col.col-num   { width: 3%; }
  col.col-name  { width: 22%; }
  col.col-day   { width: 10%; }
  col.col-notes { width: 13%; }
  th { padding: 3px 2px; font-size: 7pt; text-align: center; white-space: nowrap; overflow: hidden; }
  th.name-col { text-align: left; }
  td { padding: 2px 3px; vertical-align: middle; height: 17px; }
  td.num, td.day { text-align: center; }
  td.name { text-align: left; unicode-bidi: plaintext; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  td.notes, .legend { font-size: 7pt; }
  .legend { margin-top: 6px; color: ${PRINT.muted}; }
  .legend span { margin: 0 10px; }
  .footer { margin-top: 12px; display: flex; justify-content: space-between; }
  .footer div { border-top: 1px solid ${PRINT.ink}; padding-top: 3px; width: 120px; text-align: center; }
`;

export const WEEKLY_COLGROUP = `
  <colgroup>
    <col class="col-num">
    <col class="col-name">
    <col class="col-day"><col class="col-day"><col class="col-day">
    <col class="col-day"><col class="col-day"><col class="col-day">
    <col class="col-notes">
  </colgroup>
`;

export const STATUS_MARKS: Record<string, string> = {
  Present: "\u2713",
  Absent: "\u2717",
  Late: "L",
  "Half Day": "\u00BD",
  Leave: "\u2014",
};
