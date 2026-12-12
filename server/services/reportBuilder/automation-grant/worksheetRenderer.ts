import type ExcelJS from "exceljs";
import Decimal from "decimal.js";
import { buildUniversalExcelWorkbook } from "@shared/universal-excel/engine";
import { hasXmlUnsafeCharacter } from "@shared/reportBuilder/textSafety";
import {
  WORKSHEET_LAYOUT_LIMITS as L,
  WorksheetLayoutError,
  type PlannedCell,
  type WorksheetPlan,
} from "@shared/reportBuilder/worksheetLayout";

type PresentCellValue = Exclude<PlannedCell["value"], null>;
function unrepresentable(): never {
  throw new WorksheetLayoutError("UNSAFE_VALUE", "Cell cannot be represented safely in Excel");
}
function textCellValue(value: PresentCellValue): string {
  if (typeof value !== "string" || value.length > L.textChars || hasXmlUnsafeCharacter(value)) unrepresentable();
  // ExcelJS strings are string cells, never formula or hyperlink objects.
  return value;
}
function booleanCellValue(value: PresentCellValue): boolean {
  if (typeof value !== "boolean") unrepresentable();
  return value;
}
function dateCellValue(value: PresentCellValue): Date {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < "1900-03-01") unrepresentable();
  const date = new Date(value + "T00:00:00.000Z");
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) unrepresentable();
  return date;
}
function decimalCellValue(value: PresentCellValue): number {
  if ((typeof value !== "string" && typeof value !== "number") || !/^-?\d+(\.\d+)?$/.test(String(value)))
    unrepresentable();
  const exact = new Decimal(value);
  const number = exact.toNumber();
  if (!Number.isFinite(number) || exact.sd() > 15 || !exact.eq(new Decimal(number))) unrepresentable();
  return number;
}
function integerCellValue(value: PresentCellValue): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) unrepresentable();
  return decimalCellValue(value);
}
const CELL_VALUE_CONVERTERS = new Map<PlannedCell["type"], (value: PresentCellValue) => ExcelJS.CellValue>([
  ["text", textCellValue],
  ["timestamp", textCellValue],
  ["boolean", booleanCellValue],
  ["date", dateCellValue],
  ["integer", integerCellValue],
  ["decimal", decimalCellValue],
]);

export function cellValue(cell: PlannedCell): ExcelJS.CellValue {
  const value = cell.value;
  if (value === null) return null;
  const convert = CELL_VALUE_CONVERTERS.get(cell.type);
  return convert ? convert(value) : undefined;
}

/** Basic renderer for native templates. Imported layouts require Phase 9
 * style relocation; never silently replace original formatting with defaults.
 * Internal plans only, not a client-supplied workbook API.
 */
export function renderPlannedWorkbook(plan: WorksheetPlan, title: string): ExcelJS.Workbook {
  if (plan.origin === "imported")
    throw new WorksheetLayoutError("IMPORT_STYLE_PENDING", "Imported style rendering requires formatting integration");
  if (plan.sheets.some((sheet) => sheet.formatting))
    throw new WorksheetLayoutError("FORMAT_CONFIG", "Use formatted workbook renderer for configured styles");
  // Preflight all data before any workbook is constructed.
  const prepared = plan.sheets.map((sheet) => sheet.cells.map((cell) => ({ cell, value: cellValue(cell) })));
  const { workbook } = buildUniversalExcelWorkbook({
    schemaVersion: 1,
    title,
    mode: "import-template",
    sheets: plan.sheets.map((sheet, i) => ({
      kind: "custom" as const,
      name: sheet.name,
      build: (ws: ExcelJS.Worksheet) => {
        for (const merge of sheet.merges) ws.mergeCells(merge.top, merge.left, merge.bottom, merge.right);
        for (const { cell, value } of prepared[i]) {
          const target = ws.getCell(cell.row, cell.column);
          target.value = value;
          if (cell.type === "date") target.numFmt = "dd/mm/yyyy";
          else if (cell.type === "integer") target.numFmt = "#,##0";
          else if (cell.type === "decimal") target.numFmt = "0.###############";
        }
      },
    })),
  });
  return workbook;
}
