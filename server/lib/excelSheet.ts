import type ExcelJS from "exceljs";
import fs from "fs";
import path from "path";
import { toArrayBuffer } from "./bufferCompatibility";

/** The logo printed on reports. */
export const COMPANY_LOGO_PATH = path.join(process.cwd(), "server", "hmd-logo.png");

/** A plain background colour for a cell or row, such as "FF1F3864". */
export function solidFill(argb: string): ExcelJS.FillPattern {
  return { type: "pattern", pattern: "solid", fgColor: { argb } };
}

/** Adds the company logo to a workbook. Null when it cannot be read: a report is still sent without it. */
export function companyLogoImage(workbook: ExcelJS.Workbook): number | null {
  try {
    if (!fs.existsSync(COMPANY_LOGO_PATH)) return null;
    return workbook.addImage({ buffer: toArrayBuffer(fs.readFileSync(COMPANY_LOGO_PATH)), extension: "jpeg" });
  } catch {
    return null;
  }
}

/** Makes each column as wide as its longest text, between 16 and 40 characters. */
export function fitColumns(sheet: ExcelJS.Worksheet): void {
  sheet.columns.forEach((column) => {
    let longest = 12;
    column.eachCell?.({ includeEmpty: false }, (cell) => {
      longest = Math.max(longest, String(cell.value || "").length);
    });
    column.width = Math.min(longest + 4, 40);
  });
}
