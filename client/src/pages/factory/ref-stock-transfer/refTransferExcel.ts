import { parseFactoryTransferColumn } from "@shared/factoryRefStockTransfer";
import type { FactoryLostBaleRow } from "@shared/factoryLostBales";
import { factoryStockText } from "@/i18n/catalog/factory-stock";

const HEADER = ["REF CODE", "Article", "Product", "Weight (kg)", "Validation", "Last known location", "Status"];
const WIDTHS = [24, 18, 36, 16, 60, 28, 18];

/** Writes REF rows (or an empty template) through the shared Excel helper. */
export async function downloadRefRows(filename: string, rows: FactoryLostBaleRow[]) {
  const XLSX = await import("@/lib/excelHelper");
  const sheet = XLSX.utils.aoa_to_sheet([
    HEADER,
    ...rows.map((row) => [
      row.reference,
      row.articleCode ?? "",
      row.productName ?? "",
      row.weightKg ?? "",
      row.error ?? "",
      row.locationName ?? "",
      row.status ?? "",
    ]),
  ]);
  sheet["!cols"] = WIDTHS.map((wch) => ({ wch }));
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "REF codes");
  await XLSX.writeFile(workbook, filename + ".xlsx");
}

/** Reads REF codes from a CSV or the first column of an .xlsx workbook. */
export async function readRefReferences(file: File) {
  if (file.size > 10 * 1024 * 1024) throw new Error(factoryStockText("factory-stock.theSpreadsheetMustBe"));
  if (/\.csv$/i.test(file.name)) return parseFactoryTransferColumn(await file.text());
  const XLSX = await import("@/lib/excelHelper");
  const workbook = await XLSX.read(file);
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!sheet) throw new Error(factoryStockText("factory-stock.noWorksheetFound"));
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: "" });
  return parseFactoryTransferColumn(rows.map((row) => String(row[0] ?? "")).join("\n"));
}
