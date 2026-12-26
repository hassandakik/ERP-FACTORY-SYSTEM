import { spreadsheetImportLimitBytes, sizeLimitLabel } from "@shared/fileSizePolicy";
import type ExcelJS from "exceljs";
import { factorySetupText } from "@/i18n/catalog/factory-setup";

const REFERENCE_HEADERS = new Set([
  "ref",
  "refcode",
  "reference",
  "referencecode",
  "referencenumber",
  "balereference",
  "baleref",
  "balerefcode",
  "balereferencenumber",
  "barcode",
  "barcodenumber",
  "balebarcode",
  "balecode",
  "stockreference",
]);
const MAX_ROWS = 1000;
const clean = (text: string) => text.replace(/^\uFEFF/, "").trim();
const headerKey = (text: string) =>
  clean(text)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

/** Parse one reference per row; use the reference column, never quantity or article SKU columns. */
export function extractFinalizedReturnReferences(sheet: ExcelJS.Worksheet): string[] {
  if (!sheet || !sheet.actualRowCount) throw new Error(factorySetupText("factory-setup.theSpreadsheetHasNo"));
  let column = 1;
  let startRow = 1;
  for (let rowIndex = 1; rowIndex <= Math.min(sheet.rowCount, 10); rowIndex += 1) {
    const row = sheet.getRow(rowIndex);
    for (let colIndex = 1; colIndex <= Math.min(row.cellCount, 30); colIndex += 1) {
      if (REFERENCE_HEADERS.has(headerKey(row.getCell(colIndex).text))) {
        column = colIndex;
        startRow = rowIndex + 1;
        break;
      }
    }
    if (startRow !== 1) break;
  }
  // If no known header was found, accept a one-column headerless list.
  if (startRow === 1 && sheet.getRow(1).cellCount > 1) {
    throw new Error(factorySetupText("factory-setup.noRefCodeReference"));
  }
  const references: string[] = [];
  for (let rowIndex = startRow; rowIndex <= sheet.rowCount; rowIndex += 1) {
    const cell = sheet.getRow(rowIndex).getCell(column);
    const value = clean(cell.text);
    if (!value) continue;
    if (value.length > 100)
      throw new Error(factorySetupText("factory-setup.referenceOnRowExceeds", { rowIndex: String(rowIndex) }));
    references.push(value);
    if (references.length > MAX_ROWS) throw new Error(factorySetupText("factory-setup.maximum1000Reference"));
  }
  if (!references.length) throw new Error(factorySetupText("factory-setup.theSpreadsheetHasNo2"));
  return references;
}

export async function readFinalizedReturnImport(file: File, role?: string | null): Promise<string[]> {
  if (!/\.(xlsx|csv)$/i.test(file.name)) throw new Error(factorySetupText("factory-setup.selectAXlsxOr"));
  if (file.size > spreadsheetImportLimitBytes(role) || !file.size)
    throw new Error(
      factorySetupText("factory-setup.spreadsheetIsEmptyOr", {
        sizeLimitLabel: String(sizeLimitLabel(spreadsheetImportLimitBytes(role))),
      })
    );
  const { read } = await import("@/lib/excelHelper");
  const workbook = await read(await file.arrayBuffer(), { type: "array" });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!sheet) throw new Error(factorySetupText("factory-setup.theSpreadsheetHasNo3"));
  return extractFinalizedReturnReferences(sheet);
}
