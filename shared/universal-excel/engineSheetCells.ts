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
    if (options.validateRequired && columns[i].required && (value === undefined || value === null || value === "")) {
      throw new Error("Missing required Excel value for " + columns[i].key + " at row " + rowNumber);
    }
    const cell = row.getCell(i + 1);
    cell.value = asCell(value, column);
    applyReportCellFormat(cell, column, data, options.reportMode);
  }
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
    const dateFormat = spec.dateFormat ?? design?.dateFormat;
    const defaultFormat = design
      ? reportColumnNumberFormat(cols[i], spec.currencyCode, dateFormat)
      : defaultNumFmt(cols[i].type, dateFormat);
    col.numFmt = cols[i].numFmt ?? defaultFormat ?? "General";
    if (design) {
      const numericColumn = ["integer", "decimal", "money", "percentage", "formula"].includes(cols[i].type ?? "");
      col.alignment = {
        vertical: "middle",
        horizontal: numericColumn ? "right" : cols[i].type === "date" ? "center" : "left",
      };
    }
  }
}
