import { XL } from "@shared/reportColors";
import type ExcelJS from "exceljs";
import fs from "fs";
import { toArrayBuffer } from "./bufferCompatibility";
import { COMPANY_LOGO_PATH } from "./companyLogo";

/** A plain background colour for a cell or row, such as XL.brand. */
export function solidFill(argb: string): ExcelJS.FillPattern {
  return { type: "pattern", pattern: "solid", fgColor: { argb } };
}

/**
 * Adds the company's saved logo to a workbook, or the system logo when it has none.
 * Null when it cannot be read: a report is still sent without it.
 */
export function companyLogoImage(workbook: ExcelJS.Workbook, savedLogo?: string | null): number | null {
  try {
    if (savedLogo) {
      return workbook.addImage({
        base64: savedLogo,
        extension: savedLogo.startsWith("data:image/png") ? "png" : "jpeg",
      });
    }
    if (!fs.existsSync(COMPANY_LOGO_PATH)) return null;
    return workbook.addImage({ buffer: toArrayBuffer(fs.readFileSync(COMPANY_LOGO_PATH)), extension: "jpeg" });
  } catch {
    return null;
  }
}

export interface CompanyHeadingLayout {
  /** How many columns the company name is centred over. */
  columns: number;
  /** Where the logo starts, in columns from the left. */
  logoColumn?: number;
  logoWidth?: number;
  logoHeight?: number;
  fontSize?: number;
}

/** Puts the company's logo and name at the top of a report. */
export function addCompanyHeading(
  workbook: ExcelJS.Workbook,
  sheet: ExcelJS.Worksheet,
  company: { heading: string; appearance: { logoDataUrl: string | null } },
  { columns, logoColumn = 0, logoWidth = 300, logoHeight = 90, fontSize = 16 }: CompanyHeadingLayout
): void {
  const logoRow = sheet.addRow([]);
  logoRow.height = logoHeight;
  const logoId = companyLogoImage(workbook, company.appearance.logoDataUrl);
  if (logoId !== null) {
    const tl = { col: logoColumn, row: logoRow.number - 1 };
    sheet.addImage(logoId, { tl, ext: { width: logoWidth, height: logoHeight } });
  }
  const nameRow = sheet.addRow([company.heading]);
  nameRow.getCell(1).font = { bold: true, size: fontSize, color: { argb: XL.brand } };
  nameRow.getCell(1).alignment = { horizontal: "center", vertical: "middle" };
  sheet.mergeCells(nameRow.number, 1, nameRow.number, columns);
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
