// Extracted from ./worksheetPlanner.ts
import type { TemplateSection, TemplateTable, TemplateFinancial } from "@shared/reportBuilder/templateDefinition";
import {
  WorksheetLayoutError,
  type CellRectangle,
  type PlannedCell,
  type SectionRange,
} from "@shared/reportBuilder/worksheetLayout";
import type { PreparedTable } from "./layoutTable";
import type { PreparedFinancial } from "../financial-amounts/financialAnalysisEngine";
import { defined } from "@shared/defined";

export interface SheetGrids {
  readonly tables: Map<string, PreparedTable>;
  readonly financial: Map<string, PreparedFinancial>;
}
export interface CellSink {
  readonly cells: PlannedCell[];
  readonly merges: CellRectangle[];
}

function pushHeaderCells(sink: CellSink, top: number, left: number, columns: readonly { header: string }[]): void {
  columns.forEach((column, i) =>
    sink.cells.push({ row: top, column: left + i, value: column.header, type: "text", role: "header" })
  );
}

function emitFinancialCells(
  section: TemplateFinancial,
  range: SectionRange,
  analysis: PreparedFinancial,
  sink: CellSink
) {
  const { top, left } = range.bounds;
  pushHeaderCells(sink, top, left, section.financial.columns);
  analysis.rows.forEach((row, i) =>
    analysis.fields.forEach((field, j) => {
      sink.cells.push({
        row: top + i + 1,
        column: left + j,
        value: row[field.key as keyof typeof row],
        type: field.type,
        role: "detail",
      });
    })
  );
  if (!analysis.footer || !range.footer) return;
  const footer = analysis.footer;
  const footerTop = range.footer.top;
  analysis.fields.forEach((field, j) =>
    sink.cells.push({
      row: footerTop,
      column: left + j,
      value: footer[field.key as keyof typeof footer],
      type: field.type,
      role: "footer",
    })
  );
}

function assertProjectedCell(row: PreparedTable["rows"][number], field: PreparedTable["fields"][number]): void {
  if (!Object.hasOwn(row, field.key) || row[field.key] === undefined || (row[field.key] === null && !field.nullable)) {
    throw new WorksheetLayoutError("INVALID_FIELD", "Required projected cell is missing");
  }
}

function emitTableFooter(
  section: TemplateTable,
  range: SectionRange,
  footerRow: number,
  table: PreparedTable,
  sink: CellSink
) {
  sink.cells.push({
    row: footerRow,
    column: range.bounds.left,
    value: section.footerLabel,
    type: "text",
    role: "footer",
  });
  for (const [field, value] of table.totals) {
    const column = defined(
      range.columns.find((c) => c.field === field),
      `total column ${field}`
    );
    sink.cells.push({
      row: footerRow,
      column: column.column,
      value,
      type: typeof value === "number" ? "integer" : "decimal",
      role: "footer",
    });
  }
}

function emitTableCells(section: TemplateTable, range: SectionRange, table: PreparedTable, sink: CellSink): void {
  const { top, left, right } = range.bounds;
  pushHeaderCells(sink, top, left, section.columns);
  table.rows.forEach((row, i) =>
    table.fields.forEach((field, j) => {
      assertProjectedCell(row, field);
      sink.cells.push({ row: top + 1 + i, column: left + j, value: row[field.key], type: field.type, role: "detail" });
    })
  );
  if (range.empty) {
    sink.cells.push({ row: range.empty.top, column: left, value: section.emptyLabel, type: "text", role: "empty" });
    if (right > left) sink.merges.push(range.empty);
  }
  if (range.footer) emitTableFooter(section, range, range.footer.top, table, sink);
}

export function emitSectionCells(
  section: TemplateSection,
  range: SectionRange,
  grids: SheetGrids,
  sink: CellSink
): void {
  const { top, left, right } = range.bounds;
  if (section.kind === "label") {
    sink.cells.push({ row: top, column: left, value: section.text, type: "text", role: "label" });
    if (right > left) sink.merges.push(range.bounds);
    return;
  }
  if (section.kind === "financial") {
    emitFinancialCells(
      section,
      range,
      defined(grids.financial.get(section.key), `financial grid ${section.key}`),
      sink
    );
    return;
  }
  if (section.kind === "formula") return; // Calculated after every worksheet has resolved its ranges.
  if (section.kind !== "table") throw new WorksheetLayoutError("UNMAPPED_SECTION", "Section still needs mapping");
  emitTableCells(section, range, defined(grids.tables.get(section.key), `table grid ${section.key}`), sink);
}
