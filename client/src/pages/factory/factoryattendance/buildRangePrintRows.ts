// Extracted from ./utils.tsx
import type { AttendanceRecord, PrintLang, WorkerRow } from "./types";
import { STATUS_MARKS } from "./utilsBuildRangeSheet";
import { escHtml } from "./buildWeeklyBlankSheetRows";
import { STATUS_PRINT_COLORS } from "./buildWeeklyResultsSheetRows";

export function buildRangePrintRows(
  attendance: AttendanceRecord[],
  lang: PrintLang,
  dates: string[],
  workers: WorkerRow[]
) {
  const lookup = new Map<number, Map<string, string>>();
  for (const r of attendance) {
    let byDate = lookup.get(r.workerId);
    if (!byDate) {
      byDate = new Map();
      lookup.set(r.workerId, byDate);
    }
    byDate.set(r.attendanceDate, r.status);
  }

  const titleLabel = lang === "ar" ? "كشف الحضور" : "Attendance Sheet";
  const workerLabel = lang === "ar" ? "اسم العامل" : "Worker Name";
  const totalPLabel = lang === "ar" ? "حضور" : "P";
  const totalALabel = lang === "ar" ? "غياب" : "A";

  const dateHeaders = dates
    .map((d) => {
      const dt = new Date(d + "T00:00:00");
      const day = dt.getDate();
      const weekday = dt.toLocaleDateString(lang === "ar" ? "ar-SA" : "en-US", { weekday: "short" });
      const isFri = dt.getDay() === 5;
      const isSat = dt.getDay() === 6;
      const bg = isFri || isSat ? ' style="background:#f0f0f0"' : "";
      return `<th${bg}>${day}<br/><span style="font-size:6pt;color:#777">${weekday}</span></th>`;
    })
    .join("");

  const rows = workers
    .map((w, i) => {
      const wMap = lookup.get(w.id) ?? new Map();
      let presentCount = 0,
        absentCount = 0;
      const dayCells = dates
        .map((d) => {
          const dt = new Date(d + "T00:00:00");
          const isFri = dt.getDay() === 5;
          const isSat = dt.getDay() === 6;
          const status = wMap.get(d) ?? "Present";
          const mark = STATUS_MARKS[status] ?? escHtml(status.charAt(0));
          const color = STATUS_PRINT_COLORS[status] ?? "#374151";
          if (status === "Absent") absentCount++;
          else presentCount++;
          const bgStyle = isFri || isSat ? "background:#f7f7f7;" : "";
          return `<td class="day" style="${bgStyle}color:${color};font-weight:600">${mark}</td>`;
        })
        .join("");
      return `<tr>
      <td class="num">${i + 1}</td>
      <td class="name" dir="auto">${escHtml(w.fullName)}</td>
      ${dayCells}
      <td class="day" style="color:#15803d;font-weight:700">${presentCount}</td>
      <td class="day" style="color:#b91c1c;font-weight:700">${absentCount}</td>
    </tr>`;
    })
    .join("");
  return { titleLabel, workerLabel, totalPLabel, totalALabel, dateHeaders, rows };
}
