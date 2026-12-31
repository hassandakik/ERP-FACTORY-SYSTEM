/**
 * Turns the shared brand colour of a finished workbook, and its lighter shades,
 * into the accent colour a company saved in Settings. Values, formulas and the
 * colours that carry a meaning (paid, late, warning) are never touched.
 */
import type ExcelJS from "exceljs";
import { brandShades, XL } from "../reportColors";
import { readableTextOn, type ResolvedUniversalExcelAppearance } from "./design";

function accentMap(accent: string): ReadonlyMap<string, string> {
  const shades = Object.entries(brandShades(accent.slice(2)));
  return new Map(shades.map(([name, hex]) => [XL[name as keyof ReturnType<typeof brandShades>], `FF${hex}`]));
}

function recolorCell(cell: ExcelJS.Cell, shades: ReadonlyMap<string, string>): void {
  const { fill, font } = cell;
  const newFill = fill?.type === "pattern" ? shades.get(String(fill.fgColor?.argb)) : undefined;
  if (newFill && fill.type === "pattern") cell.fill = { ...fill, fgColor: { argb: newFill } };
  const text = String(font?.color?.argb);
  const newText = newFill && text === XL.white ? readableTextOn(newFill) : shades.get(text);
  if (newText) cell.font = { ...font, color: { argb: newText } };
}

/** For one sheet. Does nothing for a company that kept the standard colour. */
export function applySheetAccent(sheet: ExcelJS.Worksheet, design: ResolvedUniversalExcelAppearance): void {
  if (design.palette.primary === XL.brand) return;
  const shades = accentMap(design.palette.primary);
  sheet.eachRow((row) => row.eachCell({ includeEmpty: true }, (cell) => recolorCell(cell, shades)));
}

/** For every sheet of a workbook. */
export function applyCompanyAccent(workbook: ExcelJS.Workbook, design: ResolvedUniversalExcelAppearance): void {
  workbook.eachSheet((sheet) => applySheetAccent(sheet, design));
}
