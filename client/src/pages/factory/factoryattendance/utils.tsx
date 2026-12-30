import { optionalSpecializedExcelAppearance } from "@/lib/excelAppearanceClient";
import { styleFactoryOperationalWorkbook } from "@shared/universal-excel/factoryOperationalStyle";
/**
 * Pure helpers and lookup tables for the FactoryAttendance page.
 *
 * Extracted from FactoryAttendance.tsx during the Phase 4 god-file split.
 */
import type { AttendanceRecord, AttendanceStatus, PrintLang, ViewMode, WeekDay, WorkerRow } from "./types";
import {
  WEEKLY_COLGROUP,
  WEEKLY_CSS,
  buildRangeSheet,
  weekLabel,
  type AttendancePersonKind,
} from "./utilsBuildRangeSheet";
import { buildWeeklyBlankSheetRows, escHtml } from "./buildWeeklyBlankSheetRows";
export { escHtml } from "./buildWeeklyBlankSheetRows";
import { buildWeeklyResultsSheetRows } from "./buildWeeklyResultsSheetRows";
export { STATUS_PRINT_COLORS } from "./buildWeeklyResultsSheetRows";
import { buildRangePrintRows } from "./buildRangePrintRows";
export type { AttendancePersonKind } from "./utilsBuildRangeSheet";
export {
  LABELS,
  PERSON_LABELS,
  STATUS_COLORS,
  STATUS_MARKS,
  WEEKLY_COLGROUP,
  WEEKLY_CSS,
  buildRangeSheet,
  buildWeeklySheet,
  exportWeeklyExcel,
  generateDateRange,
  getWeekDays,
  localDateStr,
  setModeInUrl,
  todayStr,
  weekLabel,
} from "./utilsBuildRangeSheet";

export const STATUS_OPTIONS: AttendanceStatus[] = ["Present", "Absent", "Late", "Half Day", "Leave"];

export function getInitialMode(): ViewMode {
  const p = new URLSearchParams(window.location.search);
  return p.get("mode") === "perWorker" ? "perWorker" : "daily";
}

export function generateWeeklyBlankSheetHtml(
  workers: WorkerRow[],
  weekDays: WeekDay[],
  shift: string,
  lang: PrintLang,
  kind: AttendancePersonKind = "worker"
) {
  const blankSheetRows = buildWeeklyBlankSheetRows(lang, kind, weekDays, workers);
  const { L, P, dayHeaders, rows } = blankSheetRows;

  const htmlLang = lang === "ar" ? "ar" : "en";

  return `<!DOCTYPE html>
<html lang="${htmlLang}" dir="ltr">
<head>
  <meta charset="utf-8" />
  <title>${L.title}</title>
  <style>
    ${WEEKLY_CSS}
  </style>
</head>
<body>
  <h1>${L.title}</h1>
  <div class="subtitle">
    ${L.week}: <strong>${weekLabel(weekDays)}</strong>
    ${shift ? `&nbsp;&nbsp;|&nbsp;&nbsp; ${L.shift}: <strong>${escHtml(shift)}</strong>` : ""}
    &nbsp;&nbsp;|&nbsp;&nbsp; ${P.total}: <strong>${workers.length}</strong>
  </div>
  <table>
    ${WEEKLY_COLGROUP}
    <thead className="sticky top-0 z-30 bg-muted">
      <tr>
        <th>#</th>
        <th class="name-col">${P.name}</th>
        ${dayHeaders}
        <th>${L.notes}</th>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>
  <div class="legend">
    <span><strong>${lang === "ar" ? "\u062D" : "P"}</strong> = ${lang === "ar" ? "\u062D\u0627\u0636\u0631" : "Present"}</span>
    <span><strong>${lang === "ar" ? "\u063A" : "A"}</strong> = ${lang === "ar" ? "\u063A\u0627\u0626\u0628" : "Absent"}</span>
    <span>${L.mark}</span>
  </div>
  <div class="footer">
    <div>${L.preparedBy}</div>
    <div>${L.supervisor}</div>
    <div>${L.approvedBy}</div>
  </div>
</body>
</html>`;
}

export function generateWeeklyResultsSheetHtml(
  workers: WorkerRow[],
  attendanceMap: Record<number, AttendanceStatus>,
  notesMap: Record<number, string>,
  weekDays: WeekDay[],
  selectedDate: string,
  shift: string,
  lang: PrintLang,
  kind: AttendancePersonKind = "worker"
) {
  const resultsSheetRows = buildWeeklyResultsSheetRows(
    lang,
    kind,
    weekDays,
    selectedDate,
    workers,
    attendanceMap,
    notesMap
  );
  const { L, P, dayHeaders, present, absent, rows } = resultsSheetRows;

  const htmlLang = lang === "ar" ? "ar" : "en";

  return `<!DOCTYPE html>
<html lang="${htmlLang}" dir="ltr">
<head>
  <meta charset="utf-8" />
  <title>${L.resultTitle}</title>
  <style>
    ${WEEKLY_CSS}
    .summary { display:flex; gap:20px; justify-content:center; margin-bottom:6px; font-size:8pt; }
    .summary span { font-weight:600; }
  </style>
</head>
<body>
  <h1>${L.resultTitle}</h1>
  <div class="subtitle">
    ${L.week}: <strong>${weekLabel(weekDays)}</strong>
    ${shift ? `&nbsp;&nbsp;|&nbsp;&nbsp; ${L.shift}: <strong>${escHtml(shift)}</strong>` : ""}
  </div>
  <div class="summary">
    <div>${P.total}: <span>${workers.length}</span></div>
    <div>${lang === "ar" ? "\u062D\u0627\u0636\u0631" : "Present"}: <span style="color:#15803d">${present}</span></div>
    <div>${lang === "ar" ? "\u063A\u0627\u0626\u0628" : "Absent"}: <span style="color:#b91c1c">${absent}</span></div>
  </div>
  <table>
    ${WEEKLY_COLGROUP}
    <thead className="sticky top-0 z-30 bg-muted">
      <tr>
        <th>#</th>
        <th class="name-col">${P.name}</th>
        ${dayHeaders}
        <th>${L.notes}</th>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>
  <div class="legend">
    <span><strong>${lang === "ar" ? "\u062D" : "P"}</strong> = ${lang === "ar" ? "\u062D\u0627\u0636\u0631" : "Present"}</span>
    <span><strong>${lang === "ar" ? "\u063A" : "A"}</strong> = ${lang === "ar" ? "\u063A\u0627\u0626\u0628" : "Absent"}</span>
  </div>
  <div class="footer">
    <div>${L.preparedBy}</div>
    <div>${L.supervisor}</div>
    <div>${L.approvedBy}</div>
  </div>
</body>
</html>`;
}

export async function exportRangeExcel(
  workers: WorkerRow[],
  attendance: AttendanceRecord[],
  dates: string[],
  startDate: string,
  endDate: string,
  lang: PrintLang
) {
  const XLSX = await import("@/lib/excelHelper");
  const wb = XLSX.utils.book_new();

  // Build lookup: workerId -> date -> status
  const lookup = new Map<number, Map<string, string>>();
  for (const r of attendance) {
    let byDate = lookup.get(r.workerId);
    if (!byDate) {
      byDate = new Map();
      lookup.set(r.workerId, byDate);
    }
    byDate.set(r.attendanceDate, r.status);
  }

  const activeWorkers = workers.filter((w) => w.active !== false);
  const inactiveWorkers = workers.filter((w) => w.active === false);

  const activeLabel = lang === "ar" ? "العمال النشطون" : "Active Workers";
  const inactiveLabel = lang === "ar" ? "العمال غير النشطين" : "Inactive Workers";

  const range = { lookup, dates, startDate, endDate, lang };
  const activeSheet = buildRangeSheet({
    ...range,
    workers: activeWorkers,
    sheetTitle: activeLabel,
    useBlankDefault: false,
  });
  const inactiveSheet = buildRangeSheet({
    ...range,
    workers: inactiveWorkers,
    sheetTitle: inactiveLabel,
    useBlankDefault: true,
  });

  XLSX.utils.book_append_sheet(wb, activeSheet, lang === "ar" ? "نشط" : "Active Workers");
  XLSX.utils.book_append_sheet(wb, inactiveSheet, lang === "ar" ? "غير نشط" : "Inactive Workers");

  styleFactoryOperationalWorkbook(
    wb,
    [
      { name: lang === "ar" ? "نشط" : "Active Workers", titleRow: 1, headerRow: 3 },
      { name: lang === "ar" ? "غير نشط" : "Inactive Workers", titleRow: 1, headerRow: 3 },
    ],
    await optionalSpecializedExcelAppearance()
  );
  await XLSX.writeFile(wb, `attendance-range-${startDate}-to-${endDate}.xlsx`);
}

export function generateRangePrintHtml(
  workers: WorkerRow[],
  attendance: AttendanceRecord[],
  dates: string[],
  startDate: string,
  endDate: string,
  lang: PrintLang
) {
  const rangePrintRows = buildRangePrintRows(attendance, lang, dates, workers);
  const { titleLabel, workerLabel, totalPLabel, totalALabel, dateHeaders, rows } = rangePrintRows;

  const htmlLang = lang === "ar" ? "ar" : "en";
  const dateColWidth = Math.max(3, Math.floor(70 / dates.length));

  return `<!DOCTYPE html>
<html lang="${htmlLang}" dir="ltr">
<head>
  <meta charset="utf-8" />
  <title>${titleLabel}</title>
  <style>
    @page { size: A4 landscape; margin: 8mm 10mm; }
    * { box-sizing: border-box; }
    body { font-family: 'Segoe UI', Tahoma, Arial, 'Noto Sans Arabic', sans-serif; font-size: 7pt; color: #111; margin: 0; }
    h1 { font-size: 12pt; text-align: center; margin: 0 0 2px; }
    .subtitle { text-align: center; font-size: 8pt; color: #555; margin-bottom: 6px; }
    table { width: 100%; border-collapse: collapse; margin-top: 4px; table-layout: fixed; }
    th { background: #e8e8e8; border: 1px solid #aaa; padding: 2px 1px; font-size: 6.5pt; text-align: center; white-space: nowrap; overflow: hidden; }
    th.name-col { text-align: left; width: 18%; }
    th.num-col { width: 3%; }
    th.total-col { width: ${dateColWidth + 2}%; background: #dde8f0; }
    td { border: 1px solid #ccc; padding: 1px 2px; vertical-align: middle; height: 15px; }
    td.num { text-align: center; color: #888; width: 3%; }
    td.name { text-align: left; unicode-bidi: plaintext; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; width: 18%; }
    td.day { text-align: center; width: ${dateColWidth}%; }
    tr:nth-child(even) td { background: #f9f9f9; }
    .legend { margin-top: 5px; font-size: 6.5pt; color: #555; text-align: center; }
    .legend span { margin: 0 8px; }
    @media print { button { display: none; } }
  </style>
</head>
<body>
  <h1>${titleLabel}</h1>
  <div class="subtitle">${escHtml(startDate)} &ndash; ${escHtml(endDate)} &nbsp;|&nbsp; ${workers.length} ${lang === "ar" ? "عامل" : "workers"}</div>
  <table>
    <thead>
      <tr>
        <th class="num-col">#</th>
        <th class="name-col">${workerLabel}</th>
        ${dateHeaders}
        <th class="total-col">${totalPLabel}</th>
        <th class="total-col">${totalALabel}</th>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>
  <div class="legend">
    <span><strong>&#10003;</strong> = ${lang === "ar" ? "حاضر" : "Present"}</span>
    <span><strong>&#10007;</strong> = ${lang === "ar" ? "غائب" : "Absent"}</span>
    <span><strong>L</strong> = ${lang === "ar" ? "متأخر" : "Late"}</span>
    <span><strong>&frac12;</strong> = ${lang === "ar" ? "نصف يوم" : "Half Day"}</span>
    <span><strong>&mdash;</strong> = ${lang === "ar" ? "إجازة" : "Leave"}</span>
  </div>
</body>
</html>`;
}
