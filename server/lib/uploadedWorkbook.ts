import ExcelJS from "exceljs";

import { HttpError } from "./httpError";
import { readUploadedCsv } from "./uploadedCsv";

/**
 * Reads an uploaded .xlsx with ExcelJS and returns rows in the shapes the
 * import routes used to get from SheetJS `sheet_to_json` (audit SEC-06: the
 * bundled SheetJS 0.18.5 build carries unfixed prototype-pollution and ReDoS
 * advisories; it is kept only for writing styled exports).
 *
 * Kept identical to SheetJS: the sheet's used range, raw values, the header
 * names (`__EMPTY`, `name_1` for repeats), blank-row handling, `defval`, and
 * dates as Date (cellDates) or as Excel serial numbers. Differences: header
 * names are not number-formatted, and legacy .xls files are refused (save as
 * .xlsx or .csv). CSV uploads are read by ./uploadedCsv into the same shape.
 * Header keys are defined as own properties, so a column named `__proto__`
 * cannot change a row's prototype.
 */

export const UPLOAD_SHEET_MAX_ROWS = 100_000;
export const UPLOAD_ROW_MAX_CELLS = 2_000;
/** Rows x columns of one sheet's used range. */
export const UPLOAD_SHEET_MAX_CELLS = 5_000_000;
export const UPLOAD_ZIP_MAX_ENTRIES = 10_000;
export const UPLOAD_ZIP_MAX_UNCOMPRESSED_BYTES = 512 * 1024 * 1024;

/** A cell value; `undefined` means no cell. */
export type UploadedCell = string | number | boolean | Date | null | undefined;

export interface UploadedSheet {
  name: string;
  /** Rows of the used range, first used row and column first. An empty sheet is one empty cell, A1. */
  grid: UploadedCell[][];
  /** Zero-based sheet row of grid[0]. */
  firstRow: number;
}

export interface UploadedWorkbook {
  SheetNames: string[];
  sheets: Map<string, UploadedSheet>;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const EPOCH_1900_SERIAL = 25569;

function badFile(message: string): HttpError {
  return new HttpError(400, message);
}

export const LEGACY_XLS_MESSAGE =
  "Legacy Excel .xls files are not supported. Save the file as Excel Workbook (.xlsx) or CSV (.csv) and upload it again.";

/** What the upload says it is; only used when the content is not an .xlsx zip. */
export interface UploadedFileHints {
  originalname?: string;
  mimetype?: string;
}

const OLE_MAGIC = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);

/** Decide how to read an upload: zip content is .xlsx, OLE2 content or a .xls name is legacy Excel. */
export function uploadedSpreadsheetKind(buffer: Buffer, file?: UploadedFileHints): "xlsx" | "csv" | "xls" | "unknown" {
  if (buffer.length >= 4 && buffer.readUInt32LE(0) === 0x04034b50) return "xlsx";
  const name = (file?.originalname ?? "").toLowerCase();
  if (buffer.subarray(0, 8).equals(OLE_MAGIC) || name.endsWith(".xls")) return "xls";
  const mime = (file?.mimetype ?? "").toLowerCase();
  if (name.endsWith(".csv") || mime === "text/csv" || mime === "application/csv") return "csv";
  return "unknown";
}

/** Refuse zip bombs before ExcelJS inflates the parts into memory. */
export function assertXlsxZipWithinLimits(buffer: Buffer): void {
  if (buffer.length < 22 || buffer.readUInt32LE(0) !== 0x04034b50) {
    throw badFile(
      "The file is not an .xlsx workbook or a .csv file. Save it as Excel Workbook (.xlsx) or CSV (.csv) and upload it again."
    );
  }
  const searchFrom = Math.max(0, buffer.length - 22 - 0xffff);
  let eocd = -1;
  for (let i = buffer.length - 22; i >= searchFrom; i -= 1) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw badFile("The .xlsx file is damaged.");
  const entries = buffer.readUInt16LE(eocd + 10);
  let offset = buffer.readUInt32LE(eocd + 16);
  if (entries > UPLOAD_ZIP_MAX_ENTRIES) throw new HttpError(413, "The workbook has too many parts.");
  let total = 0;
  for (let n = 0; n < entries; n += 1) {
    if (offset + 46 > buffer.length || buffer.readUInt32LE(offset) !== 0x02014b50) {
      throw badFile("The .xlsx file is damaged.");
    }
    total += buffer.readUInt32LE(offset + 24);
    if (total > UPLOAD_ZIP_MAX_UNCOMPRESSED_BYTES) {
      throw new HttpError(413, "The workbook is too large once unpacked.");
    }
    offset +=
      46 + buffer.readUInt16LE(offset + 28) + buffer.readUInt16LE(offset + 30) + buffer.readUInt16LE(offset + 32);
  }
}

function toSerial(date: Date, date1904: boolean): number {
  return EPOCH_1900_SERIAL + date.getTime() / DAY_MS - (date1904 ? 1462 : 0);
}

function plainValue(value: ExcelJS.CellValue, cellDates: boolean, date1904: boolean): UploadedCell {
  if (value === null || value === undefined) return undefined;
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return value;
  if (value instanceof Date) return cellDates ? value : toSerial(value, date1904);
  if (typeof value !== "object") return undefined;
  if ("richText" in value) return value.richText.map((run) => run.text).join("");
  if ("error" in value) return value.error === "#NULL!" ? null : undefined;
  if ("formula" in value || "sharedFormula" in value) {
    return plainValue((value as { result?: ExcelJS.CellValue }).result, cellDates, date1904);
  }
  if ("hyperlink" in value) return plainValue(value.text as ExcelJS.CellValue, cellDates, date1904);
  return undefined;
}

function readSheet(worksheet: ExcelJS.Worksheet, cellDates: boolean, date1904: boolean): UploadedSheet {
  let top = 0;
  let bottom = 0;
  let left = 0;
  let right = 0;
  const cells: Array<[row: number, col: number, value: UploadedCell]> = [];
  worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    row.eachCell({ includeEmpty: false }, (cell, colNumber) => {
      // SheetJS keeps a merged range's value on its first cell only.
      if (cell.type === ExcelJS.ValueType.Merge) return;
      const value = plainValue(cell.value, cellDates, date1904);
      if (value === undefined) return;
      cells.push([rowNumber, colNumber, value]);
      if (!top || rowNumber < top) top = rowNumber;
      if (rowNumber > bottom) bottom = rowNumber;
      if (!left || colNumber < left) left = colNumber;
      if (colNumber > right) right = colNumber;
    });
  });
  if (!top) return { name: worksheet.name, grid: [[undefined]], firstRow: 0 };
  const height = bottom - top + 1;
  if (height > UPLOAD_SHEET_MAX_ROWS || height * (right - left + 1) > UPLOAD_SHEET_MAX_CELLS) {
    throw new HttpError(413, `Sheet "${worksheet.name}" spans too many rows or columns.`);
  }
  const grid: UploadedCell[][] = Array.from({ length: bottom - top + 1 }, () => new Array(right - left + 1));
  for (const [row, col, value] of cells) grid[row - top][col - left] = value;
  return { name: worksheet.name, grid, firstRow: top - 1 };
}

/**
 * Parse an uploaded .xlsx or .csv buffer. Pass the multer file as `file` so a CSV
 * is recognised by its name or type. Throws HttpError 400/413 for refused files.
 */
export async function readUploadedWorkbook(
  buffer: Buffer,
  options: { cellDates?: boolean; file?: UploadedFileHints } = {}
): Promise<UploadedWorkbook> {
  const kind = uploadedSpreadsheetKind(buffer, options.file);
  if (kind === "xls") throw badFile(LEGACY_XLS_MESSAGE);
  if (kind === "csv") {
    return readUploadedCsv(buffer, !!options.cellDates, {
      maxRows: UPLOAD_SHEET_MAX_ROWS,
      maxCellsPerRow: UPLOAD_ROW_MAX_CELLS,
      maxCells: UPLOAD_SHEET_MAX_CELLS,
    });
  }
  assertXlsxZipWithinLimits(buffer);
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(
      buffer as unknown as ExcelJS.Buffer,
      {
        ignoreNodes: ["dataValidations", "conditionalFormatting", "extLst"],
        maxRows: UPLOAD_SHEET_MAX_ROWS,
        maxCols: UPLOAD_ROW_MAX_CELLS,
      } as Partial<ExcelJS.XlsxReadOptions>
    );
  } catch (error) {
    if (error instanceof Error && / exceeded$/.test(error.message)) {
      throw new HttpError(
        413,
        `A sheet has more than ${UPLOAD_SHEET_MAX_ROWS} rows or ${UPLOAD_ROW_MAX_CELLS} cells in a row.`
      );
    }
    throw badFile("The .xlsx file could not be read. Open it in Excel, save it as .xlsx and upload it again.");
  }
  const date1904 = Boolean(workbook.properties?.date1904);
  const sheets = new Map<string, UploadedSheet>();
  for (const worksheet of workbook.worksheets) {
    sheets.set(worksheet.name, readSheet(worksheet, !!options.cellDates, date1904));
  }
  return { SheetNames: [...sheets.keys()], sheets };
}

function setOwn(row: Record<string, unknown>, key: string, value: unknown): void {
  Object.defineProperty(row, key, { value, enumerable: true, writable: true, configurable: true });
}

function headerText(value: UploadedCell): string {
  if (value === undefined || value === null) return "__EMPTY";
  if (typeof value === "boolean") return value ? "TRUE" : "FALSE";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value);
}

/** SheetJS `sheet_to_json(sheet, { defval })`: first row as keys, blank rows skipped. */
export function sheetRowsAsObjects(sheet: UploadedSheet | undefined, options: { defval?: unknown } = {}) {
  const grid = sheet?.grid ?? [];
  if (!grid.length) return [];
  const width = grid.reduce((max, row) => Math.max(max, row.length), 0);
  const seen = new Map<string, number>();
  const keys: string[] = [];
  for (let c = 0; c < width; c += 1) {
    const base = headerText(grid[0][c]);
    let key = base;
    let count = seen.get(base) ?? 0;
    if (count) {
      do key = `${base}_${count++}`;
      while (seen.has(key));
      seen.set(base, count);
      seen.set(key, 1);
    } else seen.set(base, 1);
    keys.push(key);
  }
  const out: Record<string, unknown>[] = [];
  for (let r = 1; r < grid.length; r += 1) {
    const row: Record<string, unknown> = {};
    Object.defineProperty(row, "__rowNum__", { value: (sheet?.firstRow ?? 0) + r, enumerable: false });
    let empty = true;
    for (let c = 0; c < width; c += 1) {
      const value = grid[r][c];
      if (value === undefined) {
        if (options.defval !== undefined) setOwn(row, keys[c], options.defval);
        continue;
      }
      setOwn(row, keys[c], value);
      if (value !== null) empty = false;
    }
    if (!empty) out.push(row);
  }
  return out;
}

/** SheetJS `sheet_to_json(sheet, { header: 1, defval })`: every row of the range as an array. */
export function sheetRowsAsArrays(sheet: UploadedSheet | undefined, options: { defval?: unknown } = {}) {
  const grid = sheet?.grid ?? [];
  const width = grid.reduce((max, row) => Math.max(max, row.length), 0);
  return grid.map((source) => {
    const row: unknown[] = [];
    for (let c = 0; c < width; c += 1) {
      const value = source[c];
      if (value !== undefined) row[c] = value;
      else if (options.defval !== undefined) row[c] = options.defval;
    }
    return row;
  });
}

/** Calendar date of an Excel serial day number (1900 date system), like SheetJS SSF.parse_date_code. */
export function excelSerialDateParts(serial: number): { y: number; m: number; d: number } {
  const date = new Date((Math.floor(serial) - EPOCH_1900_SERIAL) * DAY_MS);
  return { y: date.getUTCFullYear(), m: date.getUTCMonth() + 1, d: date.getUTCDate() };
}
