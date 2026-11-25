/**
 * Report-only format resolution. Import templates retain their original masks.
 * Currency is metadata for display, never a conversion or an inferred USD value.
 */
import {
  defaultNumFmt,
  type UniversalExcelColumn,
  type UniversalExcelRecord,
  type UniversalExcelWorkbookSpec,
} from "./engineAsCell";
import { excelNumberFormat, type ExcelNumberFormatKind } from "./numberFormats";

function kindFor(column: UniversalExcelColumn): ExcelNumberFormatKind | undefined {
  if (column.numberFormat) return column.numberFormat;
  if (column.type === "integer") return "count";
  if (column.type === "decimal") return "decimal";
  if (column.type === "money") return "money";
  if (column.type === "percentage") return "percentage";
  return undefined;
}

function isMoney(kind: ExcelNumberFormatKind | undefined): kind is "money" | "unit-price" {
  return kind === "money" || kind === "unit-price";
}

function validateNumberFormat(column: UniversalExcelColumn, kind: ExcelNumberFormatKind | undefined): void {
  if (column.numberFormat && column.type !== "formula") {
    const expected =
      kind === "count" ? "integer" : isMoney(kind) ? "money" : kind === "percentage" ? "percentage" : "decimal";
    if (column.type !== expected) {
      throw new Error("Excel number format does not match the cell type: " + column.key);
    }
  }
  if (!kind && column.numberFormatOptions) {
    throw new Error("Excel number format options require a numeric column: " + column.key);
  }
}

function fixedMoneyFormat(
  column: UniversalExcelColumn,
  kind: "money" | "unit-price",
  workbookCurrency: string | undefined,
  dateFormat: UniversalExcelWorkbookSpec["dateFormat"]
): string | undefined {
  const currencyCode = column.numberFormatOptions?.currencyCode ?? workbookCurrency;
  if (currencyCode === undefined && !column.numberFormat && !column.numberFormatOptions) {
    return defaultNumFmt(column.type, dateFormat);
  }
  return excelNumberFormat(kind, { ...column.numberFormatOptions, currencyCode });
}

export function reportColumnNumberFormat(
  column: UniversalExcelColumn,
  workbookCurrency: string | undefined,
  dateFormat: UniversalExcelWorkbookSpec["dateFormat"]
): string | undefined {
  if (column.numFmt !== undefined) return column.numFmt;
  const kind = kindFor(column);
  validateNumberFormat(column, kind);
  if (column.currencyKey) {
    if (!isMoney(kind)) throw new Error("Row currency requires a money column: " + column.key);
    if (column.numberFormatOptions?.currencyCode !== undefined) {
      throw new Error("Cannot combine fixed and row currency: " + column.key);
    }
    // Each populated cell is styled from its own currency below.
    return "General";
  }
  if (!kind) return defaultNumFmt(column.type, dateFormat);
  if (isMoney(kind)) return fixedMoneyFormat(column, kind, workbookCurrency, dateFormat);
  return excelNumberFormat(kind, column.numberFormatOptions);
}

export function reportRowNumberFormat(column: UniversalExcelColumn, row: UniversalExcelRecord): string {
  const kind = kindFor(column);
  if (!isMoney(kind) || !column.currencyKey) throw new Error("Invalid row currency configuration: " + column.key);
  const currencyCode = Object.prototype.hasOwnProperty.call(row, column.currencyKey)
    ? row[column.currencyKey]
    : undefined;
  if (typeof currencyCode !== "string" || !currencyCode.trim()) {
    throw new Error("Missing Excel row currency for " + column.key);
  }
  return excelNumberFormat(kind, { ...column.numberFormatOptions, currencyCode });
}
