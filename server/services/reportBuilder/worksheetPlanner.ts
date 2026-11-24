import {
  templateDefinitionSchema,
  type TemplateWorksheet,
  type TemplateSection,
  type TemplateBinding,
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

function planSheet(
  sheet: TemplateWorksheet,
  datasets: Map<string, ReportSourceResult>,
  bindings: ReadonlyMap<string, TemplateBinding>,
  financialResults: FinancialSectionResult[],
  consume: (cells: number) => void,
  consumeFinancial: (accounts: number) => void,
  reportingDate?: string
): PlannedWorksheet {
  const byKey = new Map(sheet.sections.map((section) => [section.key, section]));
  const placed = new Map<string, SectionRange>();
  const tables = new Map<string, PreparedTable>();
  const financial = new Map<string, PreparedFinancial>();
  const visiting = new Set<string>();
  for (const section of sheet.sections) {
    if (section.kind === "pending")
      throw new WorksheetLayoutError("UNMAPPED_SECTION", "Imported section still needs mapping");
    if (section.kind === "financial") {
      const prepared = prepareFinancialAnalysis(
        section,
        sheet.key,
        bindings,
        datasets,
        consumeFinancial,
        reportingDate
      );
      financial.set(section.key, prepared);
      financialResults.push(prepared.result);
      continue;
    }
    if (section.kind !== "table") continue;
    const dataset = section.operational
      ? prepareOperationalDataset(section, bindings, datasets, reportingDate, consumeFinancial)
      : datasets.get(section.bindingKey);
    if (!dataset) throw new WorksheetLayoutError("MISSING_DATASET", "Required table dataset unavailable");
    tables.set(
      section.key,
      prepareLayoutTable(
        section,
        section.statement ? enrichStatementDataset(dataset, section.statement, datasets) : dataset
      )
    );
  }

  function place(section: TemplateSection): SectionRange {
    const existing = placed.get(section.key);
    if (existing) return existing;
    if (visiting.has(section.key) || section.kind === "pending")
      throw new WorksheetLayoutError("INVALID_TEMPLATE", "Invalid section dependency");
    visiting.add(section.key);
    let top = section.anchor.row;
    let left = section.anchor.column;
    if (section.placement) {
      const dependency = byKey.get(section.placement.relativeTo);
      if (!dependency) throw new WorksheetLayoutError("INVALID_TEMPLATE", "Missing section dependency");
      const target = place(dependency).bounds;
      if (section.placement.direction === "below") top = target.bottom + section.placement.gap + 1;
      else left = target.right + section.placement.gap + 1;
    }
    const table = tables.get(section.key);
    const analysis = financial.get(section.key);
    const grid = table ?? analysis;
    const width = grid?.width ?? (section.kind === "label" ? section.span : 1);
    const height = grid?.height ?? 1;
    const bounds = rect(top, left, height, width);
    if (bounds.top < 1 || bounds.left < 1 || bounds.bottom > L.rows || bounds.right > L.columns) {
      throw new WorksheetLayoutError("LAYOUT_LIMIT", "Section exceeds supported worksheet bounds");
    }
    for (const other of placed.values()) {
      if (rectanglesOverlap(bounds, other.bounds))
        throw new WorksheetLayoutError("COLLISION", "Worksheet sections overlap: " + other.key + " / " + section.key);
    }
    consume(height * width);
    const rowCount = grid?.rows.length ?? 0;
    const data = grid && rowCount ? rect(top + 1, left, rowCount, width) : null;
    const range: SectionRange = {
      key: section.key,
      kind: section.kind,
      originalAnchor: { ...section.anchor },
      bounds,
      header: grid ? rect(top, left, 1, width) : null,
      data,
      empty: table && !rowCount ? rect(top + 1, left, 1, width) : null,
      footer: table?.totals.size || analysis?.footer ? rect(bounds.bottom, left, 1, width) : null,
      rowCount,
      recordIdentities:
        table && !["account-statement", "manual-inputs"].includes(datasets.get(table.section.bindingKey)?.source ?? "")
          ? table.rows.map((row) => ({
              companyId: row.companyId,
              recordId: row.recordId,
              ...(table.section.bindingKey &&
              ["account-balances", "account-fx-closing"].includes(
                datasets.get(table.section.bindingKey)?.source ?? ""
              ) &&
              REPORT_ACCOUNT_KINDS.includes(row.kind as ReportAccountKind)
                ? { accountKind: row.kind as ReportAccountKind }
                : {}),
            }))
          : undefined,
      columns:
        grid?.fields.map((field, i) => ({
          field: field.key,
          type: field.type,
          column: left + i,
          data: data ? rect(data.top, left + i, rowCount, 1) : null,
        })) ?? [],
    };
    placed.set(section.key, range);
    visiting.delete(section.key);
    return range;
  }
  const sections = sheet.sections.map(place);
  const cells: PlannedCell[] = [];
  const merges: CellRectangle[] = [];
  for (const section of sheet.sections) {
    const range = placed.get(section.key)!;
    const { top, left, right } = range.bounds;
    if (section.kind === "label") {
      cells.push({ row: top, column: left, value: section.text, type: "text", role: "label" });
      if (right > left) merges.push(range.bounds);
      continue;
    }
    if (section.kind === "financial") {
      const analysis = financial.get(section.key)!;
      section.financial.columns.forEach((column, i) =>
        cells.push({ row: top, column: left + i, value: column.header, type: "text", role: "header" })
      );
      analysis.rows.forEach((row, i) =>
        analysis.fields.forEach((field, j) => {
          cells.push({
            row: top + i + 1,
            column: left + j,
            value: row[field.key as keyof typeof row],
            type: field.type,
            role: "detail",
          });
        })
      );
      if (analysis.footer && range.footer) {
        const footer = analysis.footer;
        analysis.fields.forEach((field, j) =>
          cells.push({
            row: range.footer!.top,
            column: left + j,
            value: footer[field.key as keyof typeof footer],
            type: field.type,
            role: "footer",
          })
        );
      }
      continue;
    }
    if (section.kind === "formula") continue; // Calculated after every worksheet has resolved its ranges.
    if (section.kind !== "table") throw new WorksheetLayoutError("UNMAPPED_SECTION", "Section still needs mapping");
    const table = tables.get(section.key)!;
    section.columns.forEach((column, i) =>
      cells.push({ row: top, column: left + i, value: column.header, type: "text", role: "header" })
    );
    table.rows.forEach((row, i) =>
      table.fields.forEach((field, j) => {
        if (
          !Object.hasOwn(row, field.key) ||
          row[field.key] === undefined ||
          (row[field.key] === null && !field.nullable)
        ) {
          throw new WorksheetLayoutError("INVALID_FIELD", "Required projected cell is missing");
        }
        cells.push({ row: top + 1 + i, column: left + j, value: row[field.key], type: field.type, role: "detail" });
      })
    );
    if (range.empty) {
      cells.push({ row: range.empty.top, column: left, value: section.emptyLabel, type: "text", role: "empty" });
      if (right > left) merges.push(range.empty);
    }
    if (range.footer) {
      const footerRow = range.footer.top;
      cells.push({ row: footerRow, column: left, value: section.footerLabel, type: "text", role: "footer" });
      for (const [field, value] of table.totals) {
        const column = range.columns.find((c) => c.field === field)!;
        cells.push({
          row: footerRow,
          column: column.column,
          value,
          type: typeof value === "number" ? "integer" : "decimal",
          role: "footer",
        });
      }
    }
  }
  return { key: sheet.key, name: sheet.name, sections, cells, merges, formatting: sheet.formatting };
}

/** Pure in-memory planning; no Excel mutation until every sheet passes. */
export function planReportWorksheets(input: unknown, snapshot: ReportSnapshot | null): WorksheetPlan {
  const parsed = templateDefinitionSchema.safeParse(input);
  if (!parsed.success || !parsed.data.worksheets.length)
    throw new WorksheetLayoutError("INVALID_TEMPLATE", "Invalid worksheet template");
  const definition = parsed.data;
  const datasets = resolveLayoutDatasets(definition, snapshot);
  let occupiedCells = 0;
  const bindings = new Map(definition.bindings.map((b) => [b.key, b]));
  const financialResults: FinancialSectionResult[] = [];
  let financialAccounts = 0;
  const sheets = definition.worksheets.map((sheet) => {
    if (!sheet.sections.length) throw new WorksheetLayoutError("INVALID_TEMPLATE", "Empty worksheet definition");
    return planSheet(
      sheet,
      datasets,
      bindings,
      financialResults,
      (count) => {
        occupiedCells += count;
        if (occupiedCells > L.occupiedCells)
          throw new WorksheetLayoutError("LAYOUT_LIMIT", "Report layout exceeds occupied cell budget");
      },
      (accounts) => {
        financialAccounts += accounts;
        if (financialAccounts > 50000)
          throw new WorksheetLayoutError("LAYOUT_LIMIT", "Financial analysis account-read budget exceeded");
      },
      snapshot?.metadata.reportingDate
    );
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
