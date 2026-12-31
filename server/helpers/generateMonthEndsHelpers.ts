import { XL } from "@shared/reportColors";
import { solidFill } from "../lib/excelSheet";
import { excelNumberFormat } from "@shared/universal-excel/numberFormats";
// Extracted from ./generateMonthEnds.ts
import ExcelJS from "exceljs";

export function lastDayOfMonth(year: number, month: number): string {
  const d = new Date(Date.UTC(year, month + 1, 0));
  return d.toISOString().split("T")[0];
}

export function addOneDay(dateStr: string): string {
  const d = new Date(dateStr + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().split("T")[0];
}

export const C = {
  DARK_BLUE: XL.brand,
  MID_BLUE: XL.brandMid,
  GREEN: XL.success,
  RED: XL.danger,
  GREEN_BG: XL.successSoft,
  RED_BG: XL.dangerSoft,
  YELLOW_BG: XL.warningSoft,
  AMBER_BG: XL.warningSoft,
  GRAY_BG: XL.panel,
  GRAY_HD: XL.panel,
  WHITE: XL.white,
  LIGHT_BLUE: XL.brandSoft,
  MUTED: XL.muted,
};

export const currencyFmt = excelNumberFormat("money", { currencyCode: "USD" });

export const signedFmt = '+"$"#,##0.00;-"$"#,##0.00;"-"';

export function styleHeader(cell: ExcelJS.Cell, bgArgb = C.DARK_BLUE) {
  cell.font = { bold: true, color: { argb: C.WHITE }, size: 11 };
  cell.fill = solidFill(bgArgb);
  cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  cell.border = { bottom: { style: "thin", color: { argb: XL.faint } } };
}

export function setThin(cell: ExcelJS.Cell) {
  cell.border = { bottom: { style: "hair", color: { argb: XL.line } } };
}
