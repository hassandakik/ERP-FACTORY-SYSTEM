import { excelNumberFormat } from "@shared/universal-excel/numberFormats";
import type ExcelJS from "exceljs";

export const C = {
  DARK_BLUE: "FF1E3A5F",
  MID_BLUE: "FF2D5F8A",
  GREEN: "FF16A34A",
  RED: "FFDC2626",
  GREEN_BG: "FFD1FAE5",
  RED_BG: "FFFEE2E2",
  GRAY_BG: "FFF3F4F6",
  WHITE: "FFFFFFFF",
  MUTED: "FF6B7280",
};

export const currencyFmt = excelNumberFormat("money", { currencyCode: "USD" });

export function hdr(cell: ExcelJS.Cell, bgArgb = C.DARK_BLUE) {
  cell.font = { bold: true, color: { argb: C.WHITE }, size: 10 };
  cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: bgArgb } };
  cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  cell.border = { bottom: { style: "thin", color: { argb: "FFAAAAAA" } } };
}

export function subHdr(cell: ExcelJS.Cell) {
  cell.font = { bold: true, color: { argb: C.WHITE }, size: 10 };
  cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: C.MID_BLUE } };
  cell.alignment = { horizontal: "center", vertical: "middle" };
}

export function numCell(cell: ExcelJS.Cell, value: number, _positive = true) {
  cell.value = value;
  cell.numFmt = currencyFmt;
  cell.alignment = { horizontal: "right" };
  const isPos = value >= 0;
  const bgArgb = isPos ? C.GREEN_BG : C.RED_BG;
  const fgArgb = isPos ? C.GREEN : C.RED;
  cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: bgArgb } };
  cell.font = { color: { argb: fgArgb }, size: 10 };
}

export function plainNum(cell: ExcelJS.Cell, value: number) {
  cell.value = value;
  cell.numFmt = currencyFmt;
  cell.alignment = { horizontal: "right" };
  cell.font = { size: 10 };
}
