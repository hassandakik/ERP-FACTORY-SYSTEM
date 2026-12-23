/** Excel files going in and out of the settings screens. */
import ExcelJS from "exceljs";
import { vi } from "vitest";

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export async function workbookFile(rows: unknown[][], name = "upload.xlsx"): Promise<File> {
  const book = new ExcelJS.Workbook();
  book.addWorksheet("Sheet1").addRows(rows);
  return new File([await book.xlsx.writeBuffer()], name, { type: XLSX });
}

/** Records every file the screen hands to the browser, by name. Call before the click. */
export function captureDownloads() {
  const files: Array<{ name: string; blob: Blob }> = [];
  let last: Blob | null = null;
  vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => {
    if (blob instanceof Blob) last = blob;
    return "blob:test";
  });
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    if (this.download && last) files.push({ name: this.download, blob: last });
  });
  return files;
}

/** The first sheet of a captured workbook as rows of cell values. */
export async function sheetRows(blob: Blob): Promise<unknown[][]> {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(await blob.arrayBuffer());
  const rows: unknown[][] = [];
  book.worksheets[0].eachRow((row) => rows.push(Array.isArray(row.values) ? row.values.slice(1) : []));
  return rows;
}

/** The sheet names of a captured workbook. */
export async function workbookSheets(blob: Blob): Promise<string[]> {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(await blob.arrayBuffer());
  return book.worksheets.map((sheet) => sheet.name);
}
