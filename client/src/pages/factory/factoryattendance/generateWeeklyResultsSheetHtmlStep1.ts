// Extracted from ./utils.tsx
import type { AttendanceStatus, PrintLang, WeekDay, WorkerRow } from "./types";
import { LABELS, PERSON_LABELS, STATUS_MARKS, type AttendancePersonKind } from "./utilsBuildRangeSheet";
import { escHtml } from "./generateWeeklyBlankSheetHtmlStep1";

export const STATUS_PRINT_COLORS: Record<string, string> = {
  Present: "#15803d",
  Absent: "#b91c1c",
  Late: "#b45309",
  "Half Day": "#1d4ed8",
  Leave: "#7e22ce",
};

export function generateWeeklyResultsSheetHtmlStep1(
  lang: PrintLang,
  kind: AttendancePersonKind,
  weekDays: WeekDay[],
  selectedDate: string,
  workers: WorkerRow[],
  attendanceMap: Record<number, AttendanceStatus>,
  notesMap: Record<number, string>
) {
  const L = LABELS[lang];
  const P = PERSON_LABELS[kind][lang];

  const dayHeaders = weekDays
    .map((d) => {
      const name = lang === "ar" ? d.dayNameAr : d.dayName;
      const isSelected = d.iso === selectedDate;
      const bg = isSelected ? ' style="background:#d0e0f0"' : "";
      return `<th${bg}>${name}<br/>${d.dayNum}</th>`;
    })
    .join("");

  const present = workers.filter((w) => (attendanceMap[w.id] ?? "Present") === "Present").length;
  const absent = workers.filter((w) => attendanceMap[w.id] === "Absent").length;

  const rows = workers
    .map((w, i) => {
      const status = attendanceMap[w.id] ?? "Present";
      const color = STATUS_PRINT_COLORS[status] ?? "#374151";
      const mark = STATUS_MARKS[status] ?? escHtml(status.charAt(0));
      const notes = escHtml(notesMap[w.id] ?? "");

      const dayCells = weekDays
        .map((d) => {
          if (d.iso === selectedDate) {
            return `<td class="day" style="font-weight:700;color:${color};font-size:9pt">${mark}</td>`;
          }
          return `<td class="day"></td>`;
        })
        .join("");

      return `<tr>
      <td class="num">${i + 1}</td>
      <td class="name" dir="auto">${escHtml(w.fullName)}</td>
      ${dayCells}
      <td class="notes" style="color:#555">${notes}</td>
    </tr>`;
    })
    .join("");
  return { L, P, dayHeaders, present, absent, rows };
}
