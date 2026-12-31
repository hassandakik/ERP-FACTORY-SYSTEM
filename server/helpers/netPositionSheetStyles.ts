import { XL } from "@shared/reportColors";
import { solidFill } from "../lib/excelSheet";
import { excelNumberFormat } from "@shared/universal-excel/numberFormats";
import type ExcelJS from "exceljs";

export const C = {
  DARK_BLUE: XL.brand,
  MID_BLUE: XL.brandMid,
  GREEN: XL.success,
  RED: XL.danger,
  GREEN_BG: XL.successSoft,
  RED_BG: XL.dangerSoft,
  GRAY_BG: XL.panel,
  WHITE: XL.white,
  MUTED: XL.muted,
};

export const currencyFmt = excelNumberFormat("money", { currencyCode: "USD" });

export function hdr(cell: ExcelJS.Cell, bgArgb = C.DARK_BLUE) {
  cell.font = { bold: true, color: { argb: C.WHITE }, size: 10 };
  cell.fill = solidFill(bgArgb);
  cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  cell.border = { bottom: { style: "thin", color: { argb: XL.faint } } };
}

export function subHdr(cell: ExcelJS.Cell) {
  cell.font = { bold: true, color: { argb: C.WHITE }, size: 10 };
  cell.fill = solidFill(C.MID_BLUE);
  cell.alignment = { horizontal: "center", vertical: "middle" };
}

export function numCell(cell: ExcelJS.Cell, value: number, _positive = true) {
  cell.value = value;
  cell.numFmt = currencyFmt;
  cell.alignment = { horizontal: "right" };
  const isPos = value >= 0;
  const bgArgb = isPos ? C.GREEN_BG : C.RED_BG;
  const fgArgb = isPos ? C.GREEN : C.RED;
  cell.fill = solidFill(bgArgb);
  cell.font = { color: { argb: fgArgb }, size: 10 };
}

export function plainNum(cell: ExcelJS.Cell, value: number) {
  cell.value = value;
  cell.numFmt = currencyFmt;
  cell.alignment = { horizontal: "right" };
  cell.font = { size: 10 };
}
