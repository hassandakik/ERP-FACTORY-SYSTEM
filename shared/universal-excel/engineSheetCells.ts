import type ExcelJS from "exceljs";
import type { ResolvedUniversalExcelAppearance } from "./design";
import {
  asCell,
  defaultNumFmt,
  type UniversalExcelColumn,
  type UniversalExcelRecord,
  type UniversalExcelWorkbookSpec,
} from "./engineAsCell";
import { reportColumnNumberFormat, reportRowNumberFormat } from "./reportNumberFormats";

function applyReportCellFormat(
  cell: ExcelJS.Cell,
  column: UniversalExcelColumn,
  data: UniversalExcelRecord,
  reportMode: boolean
): void {
  if (reportMode && cell.value !== null && column.currencyKey && column.numFmt === undefined) {
    cell.numFmt = reportRowNumberFormat(column, data);
  }
}

function assertRequiredCell(column: UniversalExcelColumn, value: unknown, row: number, validate: boolean): void {
  if (validate && column.required && (value === undefined || value === null || value === "")) {
    throw new Error("Missing required Excel value for " + column.key + " at row " + row);
  }
}

export function writeRow(
  worksheet: ExcelJS.Worksheet,
  rowNumber: number,
  columns: readonly UniversalExcelColumn[],
  data: UniversalExcelRecord,
  options: { validateRequired: boolean; reportMode: boolean }
): void {
  const row = worksheet.getRow(rowNumber);
  for (let i = 0; i < columns.length; i += 1) {
    const column = columns[i];
    const value = column.value ? column.value(data) : data[column.key];
    assertRequiredCell(column, value, rowNumber, options.validateRequired);
    const cell = row.getCell(i + 1);
    cell.value = asCell(value, column);
    applyReportCellFormat(cell, column, data, options.reportMode);
  }
}

function columnAlignment(column: UniversalExcelColumn): Partial<ExcelJS.Alignment> {
  const numeric = ["integer", "decimal", "money", "percentage", "formula"].includes(column.type ?? "");
  return { vertical: "middle", horizontal: numeric ? "right" : column.type === "date" ? "center" : "left" };
}

function configureColumnStyle(
  col: ExcelJS.Column,
  column: UniversalExcelColumn,
  spec: UniversalExcelWorkbookSpec,
  design?: ResolvedUniversalExcelAppearance
): void {
  const dateFormat = spec.dateFormat ?? design?.dateFormat;
  const defaultFormat = design
    ? reportColumnNumberFormat(column, spec.currencyCode, dateFormat)
    : defaultNumFmt(column.type, dateFormat);
  col.numFmt = column.numFmt ?? defaultFormat ?? "General";
  if (design) col.alignment = columnAlignment(column);
}

export function configureReportColumns(
  ws: ExcelJS.Worksheet,
  cols: readonly UniversalExcelColumn[],
  spec: UniversalExcelWorkbookSpec,
  design?: ResolvedUniversalExcelAppearance
): void {
  for (let i = 0; i < cols.length; i += 1) {
    const col = ws.getColumn(i + 1);
    col.width = cols[i].width ?? 18;
    configureColumnStyle(col, cols[i], spec, design);
  }
}
