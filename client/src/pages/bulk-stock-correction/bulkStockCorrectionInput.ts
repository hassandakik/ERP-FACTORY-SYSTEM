import { bulkStockCorrectionText } from "@/i18n/catalog/bulk-stock-correction";
export type CorrectionInput = { date: string; location: string; name: string; produced: number; remove: string };
const string = (v: unknown) =>
  String(v ?? "")
    .replace(/&#x20;|&nbsp;/gi, " ")
    .trim();
function dateValue(value: unknown): string | null {
  if (value instanceof Date && Number.isFinite(value.getTime())) return value.toISOString().slice(0, 10);
  const s = string(value);
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(s);
  const date = match
    ? (match[3].length === 2 ? "20" + match[3] : match[3]) +
      "-" +
      match[1].padStart(2, "0") +
      "-" +
      match[2].padStart(2, "0")
    : s;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const parsed = new Date(date + "T00:00:00Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date ? date : null;
}
export function validQuantity(n: number) {
  return Number.isFinite(n) && n >= 0 && n <= 999999999999 && Math.abs(n * 1000 - Math.round(n * 1000)) < 1e-6;
}
/** Accept the exported stock-history format (Date, Stock In, Location, Name,
 * Produced, Remove), or a five-column template without movement type.
 * Preserve all rows and reject malformed rows rather than silently skipping. */
export function parseCorrectionRows(matrix: unknown[][]): CorrectionInput[] {
  const output: CorrectionInput[] = [];
  for (const [i, cells] of matrix.entries()) {
    const values = cells.map(string);
    if (!values.some(Boolean) || values.every((v) => !v || /^:?-+:?$/.test(v))) continue;
    if (
      values.some((v) => /^(qty produced|quantity produced|produced)$/i.test(v)) &&
      values.some((v) => /^(item|item name|name)$/i.test(v))
    )
      continue;
    const start = cells.findIndex((v) => string(v) !== "");
    const date = dateValue(cells[start]);
    const hasType = /^stock\s+in$/i.test(values[start + 1] ?? "");
    const offset = start + (hasType ? 2 : 1);
    const location = values[offset] ?? "";
    const name = values[offset + 1] ?? "";
    const produced = Number(values[offset + 2]);
    const remove = values[offset + 3] ?? "";
    const validateDateLocation = () => {
      if (
        !date ||
        !location ||
        !name ||
        !validQuantity(produced) ||
        produced <= 0 ||
        (remove !== "" && (!validQuantity(Number(remove)) || Number(remove) > produced)) ||
        values.slice(offset + 4).some(Boolean)
      ) {
        throw new Error(
          bulkStockCorrectionText("bulk-stock-correction.invalidRowNumber", { number: i + 1 }) +
            ". Expected date (MM/DD/YYYY), location, item name, produced quantity, optional removal quantity."
        );
      }
      output.push({ date, location, name, produced, remove });
    };
    validateDateLocation();
  }
  if (!output.length || output.length > 500)
    throw new Error(bulkStockCorrectionText("bulk-stock-correction.importBetween1And"));
  return output;
}
export function parseCorrectionPaste(text: string) {
  return parseCorrectionRows(
    text
      .split(/\r?\n/)
      .map((line) =>
        line.includes("\t") ? line.split("\t") : line.includes("|") ? line.split("|") : line.trim() ? [line] : []
      )
  );
}
