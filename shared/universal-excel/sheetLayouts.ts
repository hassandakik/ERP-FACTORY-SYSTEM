/** Short ways to say which worksheets of a workbook the shared design applies to. */
import type ExcelJS from "exceljs";
import { styleSpecializedWorkbook } from "./specializedWorkbookStyle";

/** Every worksheet, each with the same title and header rows. */
export function allSheets<T extends object = object>(workbook: ExcelJS.Workbook, rows?: T) {
  return workbook.worksheets.map((sheet) => ({ name: sheet.name, ...(rows as T) }));
}

/** Every worksheet as a finished report, for a layout that is not one plain table. */
export function allReportSheets(workbook: ExcelJS.Workbook) {
  return workbook.worksheets.map((sheet) => ({ name: sheet.name, purpose: "report" as const }));
}

/** A sheet people fill in and send back: nothing in it changes, whichever company makes it. */
export function markImportTemplate(workbook: ExcelJS.Workbook, sheetName: string): void {
  styleSpecializedWorkbook(workbook, {
    appearance: undefined,
    expectedSheetNames: [sheetName],
    sheets: [{ name: sheetName, purpose: "import-template" }],
  });
}
