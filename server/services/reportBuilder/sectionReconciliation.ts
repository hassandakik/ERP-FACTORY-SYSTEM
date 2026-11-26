import type { TemplateSection, TemplateTable } from "@shared/reportBuilder/templateDefinition";
import type { ReportSourceResult } from "@shared/reportBuilder/dataSources";
import type { CellRectangle, ColumnRange, SectionRange } from "@shared/reportBuilder/worksheetLayout";
import {
  ReconciliationDecimal as D,
  failReconciliation as fail,
  headersMatch,
  numericEvidence as number,
  type PlannedCellReader,
  type SectionReconciliationContext,
} from "./reconciliationEvidence";
import { verifyFinancialSection } from "./financialSectionReconciliation";

type TemplateLabel = Extract<TemplateSection, { kind: "label" }>;
type TemplateFormula = Extract<TemplateSection, { kind: "formula" }>;

function verifyLabelSection(section: TemplateLabel, range: SectionRange, get: PlannedCellReader) {
  if (
    range.kind !== "label" ||
    get(range.bounds.top, range.bounds.left) !== section.text ||
    range.bounds.right - range.bounds.left + 1 !== section.span
  )
    fail();
}

/** Plain (non-operational, non-statement) tables: filtered captured rows, cell by cell. */
function verifyTableRows(
  section: TemplateTable,
  range: SectionRange,
  data: ReportSourceResult,
  get: PlannedCellReader
) {
  const rows = data.rows.filter((row) => section.filters.every((f) => row[f.field] === f.equals));
  if (rows.length !== range.rowCount) fail();
  for (const [i, row] of rows.entries())
    for (const column of range.columns)
      if (!range.data || get(range.data.top + i, column.column) !== row[column.field]) fail();
}

function verifyEmptyTable(section: TemplateTable, range: SectionRange, get: PlannedCellReader) {
  if (!section.allowEmpty || !range.empty || get(range.empty.top, range.empty.left) !== section.emptyLabel) fail();
}

/** Statement tables show every enriched row; captured fields must appear unchanged. */
function verifyStatementTableRows(
  range: SectionRange,
  dataRect: CellRectangle,
  data: ReportSourceResult,
  get: PlannedCellReader
) {
  if (range.rowCount !== data.rows.length) fail();
  for (const [i, row] of data.rows.entries())
    for (const col of range.columns)
      if (Object.hasOwn(row, col.field) && get(dataRect.top + i, col.column) !== row[col.field]) fail();
}

function tableColumnSum(range: SectionRange, column: ColumnRange, get: PlannedCellReader) {
  let sum = new D(0);
  if (range.data)
    for (let r = range.data.top; r <= range.data.bottom; r++) sum = sum.plus(number(get(r, column.column)));
  return sum;
}

function verifyTableTotals(section: TemplateTable, range: SectionRange, get: PlannedCellReader) {
  for (const total of section.totals) {
    const column = range.columns.find((c) => c.field === total.targetField),
      footer = range.footer;
    if (!column || !footer) fail();
    const sum = total.operation === "count" ? new D(range.rowCount) : tableColumnSum(range, column, get);
    if (!sum.eq(number(get(footer.top, column.column)))) fail();
  }
}

function verifyTableSection(section: TemplateTable, range: SectionRange, ctx: SectionReconciliationContext) {
  if (range.kind !== "table" || !headersMatch(range, section.columns, ctx.get)) fail();
  const data = ctx.datasets.get(section.bindingKey);
  if (!data) fail();
  if (!section.operational && !section.statement) verifyTableRows(section, range, data, ctx.get);
  if (!range.rowCount) {
    verifyEmptyTable(section, range, ctx.get);
    ctx.add("EMPTY_ALLOWED_TABLE", "warning", ctx.loc);
  }
  if (section.operational?.mode === "duties") ctx.add("OPERATIONAL_ESTIMATE_REVIEW", "warning", ctx.loc);
  if (section.statement && range.data) verifyStatementTableRows(range, range.data, data, ctx.get);
  verifyTableTotals(section, range, ctx.get);
}

function verifyFormulaSection(section: TemplateFormula, range: SectionRange, ctx: SectionReconciliationContext) {
  const result = ctx.plan.formulaResults?.find((r) => r.sheetKey === ctx.sheetKey && r.sectionKey === section.key);
  if (!result || !number(result.value).eq(number(ctx.get(range.bounds.top, range.bounds.left)))) fail();
}

/** Compare one planned section against its definition and captured evidence; throws on any mismatch. */
export function verifySection(section: TemplateSection, range: SectionRange, ctx: SectionReconciliationContext) {
  if (section.kind === "label") verifyLabelSection(section, range, ctx.get);
  else if (section.kind === "table") verifyTableSection(section, range, ctx);
  else if (section.kind === "financial") verifyFinancialSection(section, range, ctx);
  else if (section.kind === "formula") verifyFormulaSection(section, range, ctx);
}
