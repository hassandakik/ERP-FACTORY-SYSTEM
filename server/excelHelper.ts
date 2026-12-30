import { contentDisposition } from "./lib/contentDisposition";
import { toArrayBuffer } from "./lib/bufferCompatibility";
import ExcelJS from "exceljs";
import type { ServerResponse } from "http";
import { withHeavyExportSlot } from "./services/heavyExportCoordinator";
import { HttpError } from "./lib/httpError";
import { logger } from "./lib/logger";
import { writeWorkbookBuffer } from "./lib/exportWorker/workbookWorker";

export interface ExcelWorkbook {
  workbook: ExcelJS.Workbook;
  SheetNames: string[];
  Sheets: Record<string, ExcelJS.Worksheet>;
}

export async function readExcel(buffer: Buffer): Promise<ExcelWorkbook> {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(toArrayBuffer(buffer));
  } catch (error) {
    // ExcelJS fails with internal errors ("reading 'sheets'") on files it cannot parse.
    logger.warn("Uploaded workbook could not be read", { module: "excel", action: "read", error });
    throw new HttpError(
      400,
      "The .xlsx file could not be read. Open it in Excel, save it as .xlsx and upload it again."
    );
  }

  const SheetNames: string[] = [];
  const Sheets: Record<string, ExcelJS.Worksheet> = {};

  workbook.eachSheet((worksheet) => {
    SheetNames.push(worksheet.name);
    Sheets[worksheet.name] = worksheet;
  });

  return { workbook, SheetNames, Sheets };
}

export interface SheetJsonRow<T = Record<string, unknown>> {
  /** The 1-based worksheet row number the data came from (blank rows are skipped, so not index + 2). */
  rowNumber: number;
  data: T;
}

/**
 * sheetToJson with the real worksheet row number of each record, for callers
 * that report errors by row: ExcelJS eachRow skips blank rows, so a record's
 * array index does not map to its sheet row.
 */
export function sheetToJsonWithRowNumbers<T = Record<string, unknown>>(
  worksheet: ExcelJS.Worksheet
): SheetJsonRow<T>[] {
  const data: SheetJsonRow<T>[] = [];
  const headers: string[] = [];

  worksheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) {
      row.eachCell((cell, colNumber) => {
        headers[colNumber - 1] = String(cell.value || "");
      });
    } else {
      const rowData: Record<string, unknown> = {};
      row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
        const header = headers[colNumber - 1];
        if (header) {
          let value = cell.value;
          if (value && typeof value === "object" && "result" in value)
            value = (value as { result: ExcelJS.CellValue }).result;
          if (value && typeof value === "object" && "text" in value) value = value.text;
          rowData[header] = value;
        }
      });
      if (Object.keys(rowData).length > 0) data.push({ rowNumber, data: rowData as T });
    }
  });

  return data;
}

export function sheetToJson<T = Record<string, unknown>>(worksheet: ExcelJS.Worksheet): T[] {
  return sheetToJsonWithRowNumbers<T>(worksheet).map((row) => row.data);
}

export function createWorkbook(): ExcelJS.Workbook {
  return new ExcelJS.Workbook();
}

export function jsonToSheet(
  workbook: ExcelJS.Workbook,
  data: Record<string, unknown>[],
  sheetName: string
): ExcelJS.Worksheet {
  const worksheet = workbook.addWorksheet(sheetName);
  if (data.length === 0) return worksheet;

  const headers = Object.keys(data[0]);
  worksheet.addRow(headers);
  for (const item of data) worksheet.addRow(headers.map((header) => item[header] ?? ""));
  return worksheet;
}

export function aoaToSheet(workbook: ExcelJS.Workbook, data: unknown[][], sheetName: string): ExcelJS.Worksheet {
  const worksheet = workbook.addWorksheet(sheetName);
  for (const row of data) worksheet.addRow(row);
  return worksheet;
}

/**
 * Compatibility path for callers that genuinely need attachment bytes.
 * It shares the global heavy-export slot so standalone buffered exports cannot
 * overlap with full-company ZIP generation and multiply memory pressure.
 */
export async function writeWorkbook(workbook: ExcelJS.Workbook): Promise<Buffer> {
  return withHeavyExportSlot("excel-buffered", async () => {
    return writeWorkbookBuffer(workbook);
  });
}

export async function writeWorkbookToResponse(
  workbook: ExcelJS.Workbook,
  res: ServerResponse,
  filename: string
): Promise<void> {
  // NOTE: ExcelJS 3.x wb.xlsx.write(res) is broken — it throws "ea.results is not a Promise"
  // and produces 0-byte files. Buffer the workbook and send with res.end() instead.
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", contentDisposition(filename));
  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.setHeader("Pragma", "no-cache");

  try {
    const buf = await withHeavyExportSlot("excel-http", () => writeWorkbookBuffer(workbook));
    if (!res.destroyed && !res.writableEnded) res.end(buf);
  } catch (error) {
    if (!res.destroyed && !res.writableEnded) res.destroy(error as Error);
    throw error;
  }
}

/** The part of a response a finished file needs. */
export interface FileResponse {
  setHeader(name: string, value: number | string): unknown;
  end(bytes: Buffer): unknown;
}

/** Sends a finished .xlsx file. */
export function sendWorkbookBytes(res: FileResponse, bytes: Buffer, fileName: string): void {
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", contentDisposition(fileName));
  res.setHeader("Content-Length", bytes.byteLength);
  res.setHeader("Cache-Control", "private, no-store");
  res.end(bytes);
}

/**
 * Writes a report on the worker thread and sends it. No header is set until the
 * file is ready, so the route can still answer a write error with JSON. Exports
 * of whole companies use `writeWorkbookToResponse`, which waits for the export slot.
 */
export async function sendWorkbook(res: FileResponse, workbook: ExcelJS.Workbook, fileName: string): Promise<void> {
  sendWorkbookBytes(res, await writeWorkbookBuffer(workbook), fileName);
}
