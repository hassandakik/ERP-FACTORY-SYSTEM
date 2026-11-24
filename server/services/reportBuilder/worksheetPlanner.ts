import {
  templateDefinitionSchema,
  type TemplateWorksheet,
  type TemplateSection,
  type TemplateBinding,
  type TemplateTable,
  type TemplateFinancial,
} from "@shared/reportBuilder/templateDefinition";
import {
  REPORT_ACCOUNT_KINDS,
  type ReportAccountKind,
  type ReportSourceResult,
} from "@shared/reportBuilder/dataSources";
import type { ReportSnapshot } from "@shared/reportBuilder/snapshot";
import {
  WORKSHEET_LAYOUT_LIMITS as L,
  WorksheetLayoutError,
  type CellRectangle,
  type PlannedCell,
  type PlannedWorksheet,
  type SectionRange,
  type WorksheetPlan,
} from "@shared/reportBuilder/worksheetLayout";
import { resolveLayoutDatasets } from "./layoutSnapshot";
import { enrichStatementDataset } from "./statementDataset";
import { prepareOperationalDataset } from "./operationalDataset";
import { prepareLayoutTable, type PreparedTable } from "./layoutTable";
import { freezeReportData } from "./snapshotProvenance";
import { evaluateReportFormulas } from "./formulaEngine";
import { prepareFinancialAnalysis, type PreparedFinancial } from "./financialAnalysisEngine";
import type { FinancialSectionResult } from "@shared/reportBuilder/financialAnalysis";

export function rectanglesOverlap(a: CellRectangle, b: CellRectangle): boolean {
  return a.top <= b.bottom && a.bottom >= b.top && a.left <= b.right && a.right >= b.left;
}
const rect = (top: number, left: number, height: number, width: number): CellRectangle => ({
  top,
  left,
  bottom: top + height - 1,
  right: left + width - 1,
});

interface PlanContext {
  readonly datasets: Map<string, ReportSourceResult>;
  readonly bindings: ReadonlyMap<string, TemplateBinding>;
  readonly financialResults: FinancialSectionResult[];
  readonly consume: (cells: number) => void;
  readonly consumeFinancial: (accounts: number) => void;
  readonly reportingDate?: string;
}
interface SheetGrids {
  readonly tables: Map<string, PreparedTable>;
  readonly financial: Map<string, PreparedFinancial>;
}
interface Placement {
  readonly ctx: PlanContext;
  readonly grids: SheetGrids;
  readonly byKey: Map<string, TemplateSection>;
  readonly placed: Map<string, SectionRange>;
  readonly visiting: Set<string>;
}
interface CellSink {
  readonly cells: PlannedCell[];
  readonly merges: CellRectangle[];
}
type PlaceableSection = Exclude<TemplateSection, { kind: "pending" }>;
const UNIDENTIFIED_RECORD_SOURCES = ["account-statement", "manual-inputs"];
const ACCOUNT_KIND_SOURCES = ["account-balances", "account-fx-closing"];

function prepareTableGrid(section: TemplateTable, ctx: PlanContext): PreparedTable {
  const dataset = section.operational
    ? prepareOperationalDataset(section, ctx.bindings, ctx.datasets, ctx.reportingDate, ctx.consumeFinancial)
    : ctx.datasets.get(section.bindingKey);
  if (!dataset) throw new WorksheetLayoutError("MISSING_DATASET", "Required table dataset unavailable");
  return prepareLayoutTable(
    section,
    section.statement ? enrichStatementDataset(dataset, section.statement, ctx.datasets) : dataset
  );
}

function prepareSheetGrids(sheet: TemplateWorksheet, ctx: PlanContext): SheetGrids {
  const grids: SheetGrids = { tables: new Map(), financial: new Map() };
  for (const section of sheet.sections) {
    if (section.kind === "pending")
      throw new WorksheetLayoutError("UNMAPPED_SECTION", "Imported section still needs mapping");
    if (section.kind === "financial") {
      const prepared = prepareFinancialAnalysis(section, sheet.key, {
        bindings: ctx.bindings,
        datasets: ctx.datasets,
        consume: ctx.consumeFinancial,
        reportingDate: ctx.reportingDate,
      });
      grids.financial.set(section.key, prepared);
      ctx.financialResults.push(prepared.result);
    } else if (section.kind === "table") grids.tables.set(section.key, prepareTableGrid(section, ctx));
  }
  return grids;
}

function sectionOrigin(placement: Placement, section: PlaceableSection): { top: number; left: number } {
  const top = section.anchor.row;
  const left = section.anchor.column;
  if (!section.placement) return { top, left };
  const dependency = placement.byKey.get(section.placement.relativeTo);
  if (!dependency) throw new WorksheetLayoutError("INVALID_TEMPLATE", "Missing section dependency");
  const target = placeSection(placement, dependency).bounds;
  if (section.placement.direction === "below") return { top: target.bottom + section.placement.gap + 1, left };
  return { top, left: target.right + section.placement.gap + 1 };
}

function assertPlaceable(bounds: CellRectangle, placed: Map<string, SectionRange>, key: string): void {
  if (bounds.top < 1 || bounds.left < 1 || bounds.bottom > L.rows || bounds.right > L.columns) {
    throw new WorksheetLayoutError("LAYOUT_LIMIT", "Section exceeds supported worksheet bounds");
  }
  for (const other of placed.values()) {
    if (rectanglesOverlap(bounds, other.bounds))
      throw new WorksheetLayoutError("COLLISION", "Worksheet sections overlap: " + other.key + " / " + key);
  }
}

function accountKindOf(
  table: PreparedTable,
  row: PreparedTable["rows"][number],
  datasets: Map<string, ReportSourceResult>
): { accountKind?: ReportAccountKind } {
  return table.section.bindingKey &&
    ACCOUNT_KIND_SOURCES.includes(datasets.get(table.section.bindingKey)?.source ?? "") &&
    REPORT_ACCOUNT_KINDS.includes(row.kind as ReportAccountKind)
    ? { accountKind: row.kind as ReportAccountKind }
    : {};
}
function recordIdentities(
  table: PreparedTable | undefined,
  datasets: Map<string, ReportSourceResult>
): SectionRange["recordIdentities"] {
  if (!table || UNIDENTIFIED_RECORD_SOURCES.includes(datasets.get(table.section.bindingKey)?.source ?? ""))
    return undefined;
  return table.rows.map((row) => ({
    companyId: row.companyId,
    recordId: row.recordId,
    ...accountKindOf(table, row, datasets),
  }));
}

function sectionColumns(
  fields: readonly { key: string; type: SectionRange["columns"][number]["type"] }[] | undefined,
  left: number,
  data: CellRectangle | null,
  rowCount: number
): SectionRange["columns"] {
  return (
    fields?.map((field, i) => ({
      field: field.key,
      type: field.type,
      column: left + i,
      data: data ? rect(data.top, left + i, rowCount, 1) : null,
    })) ?? []
  );
}

function sectionRange(
  section: PlaceableSection,
  bounds: CellRectangle,
  table: PreparedTable | undefined,
  analysis: PreparedFinancial | undefined,
  datasets: Map<string, ReportSourceResult>
): SectionRange {
  const { top, left } = bounds;
  const width = bounds.right - left + 1;
  const grid = table ?? analysis;
  const rowCount = grid?.rows.length ?? 0;
  const data = grid && rowCount ? rect(top + 1, left, rowCount, width) : null;
  return {
    key: section.key,
    kind: section.kind,
    originalAnchor: { ...section.anchor },
    bounds,
    header: grid ? rect(top, left, 1, width) : null,
    data,
    empty: table && !rowCount ? rect(top + 1, left, 1, width) : null,
    footer: table?.totals.size || analysis?.footer ? rect(bounds.bottom, left, 1, width) : null,
    rowCount,
    recordIdentities: recordIdentities(table, datasets),
    columns: sectionColumns(grid?.fields, left, data, rowCount),
  };
}

function placeSection(placement: Placement, section: TemplateSection): SectionRange {
  const { placed, visiting, grids } = placement;
  const existing = placed.get(section.key);
  if (existing) return existing;
  if (visiting.has(section.key) || section.kind === "pending")
    throw new WorksheetLayoutError("INVALID_TEMPLATE", "Invalid section dependency");
  visiting.add(section.key);
  const { top, left } = sectionOrigin(placement, section);
  const table = grids.tables.get(section.key);
  const analysis = grids.financial.get(section.key);
  const grid = table ?? analysis;
  const width = grid?.width ?? (section.kind === "label" ? section.span : 1);
  const height = grid?.height ?? 1;
  const bounds = rect(top, left, height, width);
  assertPlaceable(bounds, placed, section.key);
  placement.ctx.consume(height * width);
  const range = sectionRange(section, bounds, table, analysis, placement.ctx.datasets);
  placed.set(section.key, range);
  visiting.delete(section.key);
  return range;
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
    const column = range.columns.find((c) => c.field === field)!;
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

function emitSectionCells(section: TemplateSection, range: SectionRange, grids: SheetGrids, sink: CellSink): void {
  const { top, left, right } = range.bounds;
  if (section.kind === "label") {
    sink.cells.push({ row: top, column: left, value: section.text, type: "text", role: "label" });
    if (right > left) sink.merges.push(range.bounds);
    return;
  }
  if (section.kind === "financial") {
    emitFinancialCells(section, range, grids.financial.get(section.key)!, sink);
    return;
  }
  if (section.kind === "formula") return; // Calculated after every worksheet has resolved its ranges.
  if (section.kind !== "table") throw new WorksheetLayoutError("UNMAPPED_SECTION", "Section still needs mapping");
  emitTableCells(section, range, grids.tables.get(section.key)!, sink);
}

function planSheet(sheet: TemplateWorksheet, ctx: PlanContext): PlannedWorksheet {
  const grids = prepareSheetGrids(sheet, ctx);
  const placement: Placement = {
    ctx,
    grids,
    byKey: new Map(sheet.sections.map((section) => [section.key, section])),
    placed: new Map(),
    visiting: new Set(),
  };
  const sections = sheet.sections.map((section) => placeSection(placement, section));
  const sink: CellSink = { cells: [], merges: [] };
  sheet.sections.forEach((section, i) => emitSectionCells(section, sections[i], grids, sink));
  return {
    key: sheet.key,
    name: sheet.name,
    sections,
    cells: sink.cells,
    merges: sink.merges,
    formatting: sheet.formatting,
  };
}

/** Pure in-memory planning; no Excel mutation until every sheet passes. */
export function planReportWorksheets(input: unknown, snapshot: ReportSnapshot | null): WorksheetPlan {
  const parsed = templateDefinitionSchema.safeParse(input);
  if (!parsed.success || !parsed.data.worksheets.length)
    throw new WorksheetLayoutError("INVALID_TEMPLATE", "Invalid worksheet template");
  const definition = parsed.data;
  const datasets = resolveLayoutDatasets(definition, snapshot);
  let occupiedCells = 0;
  const financialResults: FinancialSectionResult[] = [];
  let financialAccounts = 0;
  const ctx: PlanContext = {
    datasets,
    bindings: new Map(definition.bindings.map((b) => [b.key, b])),
    financialResults,
    consume: (count) => {
      occupiedCells += count;
      if (occupiedCells > L.occupiedCells)
        throw new WorksheetLayoutError("LAYOUT_LIMIT", "Report layout exceeds occupied cell budget");
    },
    consumeFinancial: (accounts) => {
      financialAccounts += accounts;
      if (financialAccounts > 50000)
        throw new WorksheetLayoutError("LAYOUT_LIMIT", "Financial analysis account-read budget exceeded");
    },
    reportingDate: snapshot?.metadata.reportingDate,
  };
  const sheets = definition.worksheets.map((sheet) => {
    if (!sheet.sections.length) throw new WorksheetLayoutError("INVALID_TEMPLATE", "Empty worksheet definition");
    return planSheet(sheet, ctx);
  });
  const calculated = evaluateReportFormulas(definition, sheets, financialResults);
  return freezeReportData({
    version: 1,
    origin: definition.origin,
    importReview: definition.importReview,
    snapshotSha256: snapshot?.metadata.sha256 ?? null,
    sheets: calculated.sheets,
    occupiedCells,
    financialResults,
    formulaResults: calculated.formulaResults,
  });
}
