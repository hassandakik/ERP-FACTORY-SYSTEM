import { HttpError } from "./httpError";
import type { UploadedCell, UploadedWorkbook } from "./uploadedWorkbook";
import { defined } from "@shared/defined";

/**
 * Reads an uploaded CSV into the same sheet shape as an .xlsx upload, giving the
 * import routes the rows SheetJS `XLSX.read` + `sheet_to_json` gave them for CSV.
 * A small parser instead of ExcelJS `csv.read`: fast-csv builds whole rows
 * before any size check and ExcelJS's own value guessing (dayjs dates, lower
 * case booleans, hex numbers) differs from what the imports used to receive.
 *
 * Same as SheetJS: one sheet "Sheet1" starting at A1 (leading blank lines are
 * part of the range), RFC 4180 quoting, `,` / `;` / tab sniffed from the first
 * line, empty fields are no cell, `TRUE`/`FALSE` are booleans, numbers allow
 * `$`, thousands commas, `%` and `(n)` for negatives, and US dates
 * (M/D/YYYY, M/D/YY, YYYY-MM-DD, YYYY/MM/DD, D-Mon-YYYY, Mon D, YYYY, with an
 * optional HH:MM[:SS]) become dates.
 * Differences, all deliberate: text is decoded as UTF-8 (SheetJS read it as
 * Latin-1, turning Arabic or accented text into mojibake; non-UTF-8 files still
 * fall back to Latin-1); dates are UTC midnights like the .xlsx path; SheetJS's
 * loose guesses ("1-2" as 2 Jan 2001, "0x1F" as 31, "2,5" as 25: commas only
 * count as thousands separators here) stay text; a field starting
 * with "=" stays text instead of becoming an empty formula cell.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const EPOCH_1900_SERIAL = 25569;
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

export interface CsvLimits {
  maxRows: number;
  maxCellsPerRow: number;
  maxCells: number;
}

function decode(buffer: Buffer): string {
  if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe) return buffer.subarray(2).toString("utf16le");
  const body =
    buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf ? buffer.subarray(3) : buffer;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(body);
  } catch {
    return body.toString("latin1");
  }
}

function sniffDelimiter(text: string): string {
  const counts: Record<string, number> = { ",": 0, ";": 0, "\t": 0 };
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '"') quoted = !quoted;
    else if (!quoted && (ch === "\n" || ch === "\r")) break;
    else if (!quoted && ch in counts) counts[ch] += 1;
  }
  return counts[";"] > counts[","] && counts[";"] >= counts["\t"] ? ";" : counts["\t"] > counts[","] ? "\t" : ",";
}

function utcDate(y: number, m: number, d: number, hh = 0, mm = 0, ss = 0): Date | undefined {
  if (y < 100) y += y < 50 ? 2000 : 1900;
  if (m < 1 || m > 12 || d < 1 || hh > 23 || mm > 59 || ss > 59) return undefined;
  const date = new Date(Date.UTC(y, m - 1, d, hh, mm, ss));
  return date.getUTCDate() === d ? date : undefined;
}

function parseDate(text: string): Date | undefined {
  const time = defined(/^(.*?)(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(text), "date/time match");
  const [hh, mm, ss] = [Number(time[2] ?? 0), Number(time[3] ?? 0), Number(time[4] ?? 0)];
  const day = time[1];
  let match = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(day);
  if (match) return utcDate(+match[1], +match[2], +match[3], hh, mm, ss);
  match = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(day);
  if (match) return utcDate(+match[3], +match[1], +match[2], hh, mm, ss);
  match = /^(\d{1,2})[- ]([a-z]{3})[a-z]*[- ](\d{2}|\d{4})$/i.exec(day);
  if (match && MONTHS.includes(match[2].toLowerCase())) {
    return utcDate(+match[3], MONTHS.indexOf(match[2].toLowerCase()) + 1, +match[1], hh, mm, ss);
  }
  match = /^([a-z]{3})[a-z]*\.? (\d{1,2}),? (\d{4})$/i.exec(day);
  if (match && MONTHS.includes(match[1].toLowerCase())) {
    return utcDate(+match[3], MONTHS.indexOf(match[1].toLowerCase()) + 1, +match[2], hh, mm, ss);
  }
  return undefined;
}

function parseNumber(text: string): number | undefined {
  let s = text.trim();
  let sign = 1;
  if (/^\(.*\)$/.test(s)) {
    sign = -1;
    s = s.slice(1, -1).trim();
  }
  const match = /^([+-]?)\$?((?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d*)?|\.\d+)(e[+-]?\d+)?(%?)$/i.exec(s);
  if (!match) return undefined;
  const value = Number(`${match[1]}${match[2].replace(/,/g, "")}${match[3] ?? ""}`);
  if (!Number.isFinite(value)) return undefined;
  return (sign * value) / (match[4] ? 100 : 1);
}

export function csvCellValue(field: string, cellDates: boolean): UploadedCell {
  if (field === "") return undefined;
  if (field === "TRUE") return true;
  if (field === "FALSE") return false;
  const number = parseNumber(field);
  if (number !== undefined) return number;
  const date = /\d/.test(field) ? parseDate(field.trim()) : undefined;
  if (date) return cellDates ? date : EPOCH_1900_SERIAL + date.getTime() / DAY_MS;
  return field;
}

/** RFC 4180 fields, stopping with 413 as soon as a limit is passed. */
function parseRows(text: string, delimiter: string, limits: CsvLimits): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let fieldStart = true;
  let width = 0;
  const tooLarge = () =>
    new HttpError(413, `The CSV has more than ${limits.maxRows} rows or ${limits.maxCellsPerRow} cells in a row.`);
  const endField = () => {
    row.push(field);
    field = "";
    fieldStart = true;
    if (row.length > limits.maxCellsPerRow) throw tooLarge();
  };
  const endRow = () => {
    endField();
    rows.push(row.length === 1 && row[0] === "" ? [] : row);
    width = Math.max(width, row.length);
    row = [];
    if (rows.length > limits.maxRows || rows.length * width > limits.maxCells) throw tooLarge();
  };
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') field += ch;
      else if (text[i + 1] === '"') {
        field += '"';
        i += 1;
      } else quoted = false;
    } else if (ch === '"' && fieldStart) {
      quoted = true;
      fieldStart = false;
    } else if (ch === delimiter) endField();
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i += 1;
      endRow();
    } else {
      field += ch;
      fieldStart = false;
    }
  }
  if (field !== "" || row.length || quoted) endRow();
  return rows;
}

/** Parse an uploaded CSV buffer as a one-sheet workbook. Throws HttpError 413 past the limits. */
export function readUploadedCsv(buffer: Buffer, cellDates: boolean, limits: CsvLimits): UploadedWorkbook {
  const text = decode(buffer);
  const rows = parseRows(text, sniffDelimiter(text), limits);
  const grid = rows.map((fields) => {
    const cells: UploadedCell[] = new Array(fields.length);
    fields.forEach((field, c) => {
      const value = csvCellValue(field, cellDates);
      if (value !== undefined) cells[c] = value;
    });
    return cells;
  });
  const sheet = { name: "Sheet1", grid: grid.length ? grid : [[undefined]], firstRow: 0 };
  return { SheetNames: [sheet.name], sheets: new Map([[sheet.name, sheet]]) };
}
