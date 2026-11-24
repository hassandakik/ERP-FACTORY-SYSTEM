// Extracted from ./useOtwCsvTools.ts: CSV parsing for the OTW ETA import.
import type { ContainerWithSupplier } from "../types";

/** One character inside a quoted field: an escaped quote, the closing quote, or plain text. */
function readQuotedChar(line: string, index: number): { text: string; advance: number; closes: boolean } {
  const char = line[index];
  if (char === '"' && line[index + 1] === '"') return { text: '"', advance: 2, closes: false };
  if (char === '"') return { text: "", advance: 1, closes: true };
  return { text: char, advance: 1, closes: false };
}

export function parseCsvLine(line: string): string[] {
  const output: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let index = 0; index < line.length; index++) {
    const char = line[index];
    if (inQuotes) {
      const step = readQuotedChar(line, index);
      current += step.text;
      index += step.advance - 1;
      inQuotes = !step.closes;
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === ",") {
      output.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }

  output.push(current.trim());
  return output;
}

const MONTHS: Record<string, string> = {
  jan: "01",
  feb: "02",
  mar: "03",
  apr: "04",
  may: "05",
  jun: "06",
  jul: "07",
  aug: "08",
  sep: "09",
  oct: "10",
  nov: "11",
  dec: "12",
};

function fullYear(rawYear: string): string {
  return rawYear.length === 2 ? "20" + rawYear : rawYear;
}

function parseSlashDate(value: string): string | null {
  const slashDate = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (!slashDate) return null;
  const [, month, day, rawYear] = slashDate;
  return fullYear(rawYear) + "-" + month.padStart(2, "0") + "-" + day.padStart(2, "0");
}

function parseNamedMonthDate(value: string): string | null {
  const namedDate = value.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{2,4})$/);
  if (!namedDate) return null;
  const [, day, monthName, rawYear] = namedDate;
  const month = MONTHS[monthName.toLowerCase()];
  if (!month) return null;
  return fullYear(rawYear) + "-" + month + "-" + day.padStart(2, "0");
}

// Excel serial date (for example, 46273 = 2026-09-08). CSV exports from
// spreadsheets may contain the underlying numeric value instead of the
// formatted date displayed in Excel.
function parseExcelSerialDate(value: string): string | null {
  const serial = Number(value);
  if (!(Number.isInteger(serial) && serial > 1000 && serial < 200000)) return null;
  const date = new Date(Date.UTC(1899, 11, 30) + serial * 24 * 60 * 60 * 1000);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 10);
}

export function normaliseDate(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  return parseSlashDate(value) ?? parseNamedMonthDate(value) ?? parseExcelSerialDate(value);
}

/**
 * Container ETA updates found in an imported CSV, in file order. Lines without a
 * container number, a readable ETA or a matching OTW container are counted as skipped.
 */
export function parseOtwEtaImport(
  text: string,
  otwContainers: ContainerWithSupplier[]
): { updates: Array<{ id: number; eta: string }>; skipped: number } {
  const csvLines = text.split(/\r?\n/).filter((line) => line.trim());
  const headerColumns = parseCsvLine(csvLines[0] || "").map((heading) => heading.toLowerCase());
  const containerColumn = headerColumns.findIndex((heading) => heading.includes("container"));
  const etaColumn = headerColumns.findIndex((heading) => heading.includes("eta"));
  const containerIndex = containerColumn >= 0 ? containerColumn : 0;
  const etaIndex = etaColumn >= 0 ? etaColumn : 2;
  const lookup = new Map<string, number>(
    otwContainers.map((container) => [container.containerNumber?.trim().toUpperCase() ?? "", container.id])
  );

  const updates: Array<{ id: number; eta: string }> = [];
  let skipped = 0;
  for (const line of csvLines.slice(1)) {
    const columns = parseCsvLine(line);
    const containerNumber = (columns[containerIndex] ?? "").toUpperCase().trim();
    const eta = normaliseDate((columns[etaIndex] ?? "").trim());
    const id = lookup.get(containerNumber);
    if (!containerNumber || !eta || !id) {
      skipped++;
      continue;
    }
    updates.push({ id, eta });
  }
  return { updates, skipped };
}
