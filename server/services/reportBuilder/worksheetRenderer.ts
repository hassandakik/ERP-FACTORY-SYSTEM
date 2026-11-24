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

export function cellValue(cell: PlannedCell): ExcelJS.CellValue {
  const value = cell.value;
  if (value === null) return null;
  const invalid = () => {
    throw new WorksheetLayoutError("UNSAFE_VALUE", "Cell cannot be represented safely in Excel");
  };
  switch (cell.type) {
    case "text":
    case "timestamp":
      if (typeof value !== "string" || value.length > L.textChars || hasXmlUnsafeCharacter(value))
        return invalid() as never;
      // ExcelJS strings are string cells, never formula or hyperlink objects.
      return value;
    case "boolean":
      if (typeof value !== "boolean") return invalid() as never;
      return value;
    case "date": {
      if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < "1900-03-01")
        return invalid() as never;
      const date = new Date(value + "T00:00:00.000Z");
      if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) return invalid() as never;
      return date;
    }
    case "integer":
    case "decimal": {
      if (cell.type === "integer" && (typeof value !== "number" || !Number.isSafeInteger(value)))
        return invalid() as never;
      if ((typeof value !== "string" && typeof value !== "number") || !/^-?\d+(\.\d+)?$/.test(String(value)))
        return invalid() as never;
      const exact = new Decimal(value);
      const number = exact.toNumber();
      if (!Number.isFinite(number) || exact.sd() > 15 || !exact.eq(new Decimal(number))) return invalid() as never;
      return number;
    }
  }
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
