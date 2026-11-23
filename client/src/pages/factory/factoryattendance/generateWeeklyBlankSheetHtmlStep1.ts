// Extracted from ./utils.tsx
import type { PrintLang, WeekDay, WorkerRow } from "./types";
import { LABELS, PERSON_LABELS, type AttendancePersonKind } from "./utilsBuildRangeSheet";

export function escHtml(str: string) {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function generateWeeklyBlankSheetHtmlStep1(
  lang: PrintLang,
  kind: AttendancePersonKind,
  weekDays: WeekDay[],
  workers: WorkerRow[]
) {
  const L = LABELS[lang];
  const P = PERSON_LABELS[kind][lang];
  const dayHeaders = weekDays
    .map((d) => {
      const name = lang === "ar" ? d.dayNameAr : d.dayName;
      return `<th>${name}<br/>${d.dayNum}</th>`;
    })
    .join("");

  const rows = workers
    .map((w, i) => {
      const dayCells = weekDays.map(() => `<td class="day"></td>`).join("");
      return `<tr>
      <td class="num">${i + 1}</td>
      <td class="name" dir="auto">${escHtml(w.fullName)}</td>
      ${dayCells}
      <td class="notes"></td>
    </tr>`;
    })
    .join("");
  return { L, P, dayHeaders, rows };
}
