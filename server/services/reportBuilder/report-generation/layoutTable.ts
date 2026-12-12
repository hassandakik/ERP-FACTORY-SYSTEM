import Decimal from "decimal.js";
import { tableFieldIssues } from "@shared/reportBuilder/layoutFieldValidation";
import type { TemplateTable } from "@shared/reportBuilder/templateDefinition";
import type {
  ReportSourceResult,
  ReportSourceColumn,
  ReportSourceRow,
  ReportCellValue,
} from "@shared/reportBuilder/dataSources";
import { WorksheetLayoutError } from "@shared/reportBuilder/worksheetLayout";

const ExactDecimal = Decimal.clone({ precision: 100 });
export interface PreparedTable {
  readonly section: TemplateTable;
  readonly fields: readonly ReportSourceColumn[];
  readonly rows: readonly ReportSourceRow[];
  readonly totals: ReadonlyMap<string, ReportCellValue>;
  readonly height: number;
  readonly width: number;
}

function decimal(value: ReportCellValue): Decimal {
  if (
    (typeof value !== "string" && typeof value !== "number") ||
    !/^-?\d+(\.\d+)?$/.test(String(value)) ||
    String(value).length > 60
  ) {
    throw new WorksheetLayoutError("INVALID_TOTAL", "Total requires a bounded, non-null numeric value");
  }
  return new ExactDecimal(value);
}

type TableTotal = TemplateTable["totals"][number];
type SumTotal = Extract<TableTotal, { operation: "sum" }>;
type FieldResolver = (name: string) => ReportSourceColumn;
const LOGISTICS_SOURCES = ["erp-logistics", "sp-logistics"];
const LOGISTICS_ESTIMATE_FIELDS = [
  "storedAmount",
  "transportFee",
  "dutyFee",
  "estimatedClearedUsd",
  "estimatedRemainingUsd",
];

const hasColumn = (section: TemplateTable, field: string) => section.columns.some((c) => c.field === field);
const hasColumns = (section: TemplateTable, fields: string[]) => fields.every((field) => hasColumn(section, field));

function assertFxClosingColumns(section: TemplateTable, data: ReportSourceResult): void {
  if (
    data.source === "account-fx-closing" &&
    hasColumn(section, "closing") &&
    !hasColumns(section, ["currency", "valuationMode", "valuationDate"])
  ) {
    throw new WorksheetLayoutError(
      "INVALID_FIELD",
      "FX closing requires visible currency, valuation mode and valuation date"
    );
  }
}
function assertLogisticsBasisColumn(section: TemplateTable, data: ReportSourceResult): void {
  if (
    LOGISTICS_SOURCES.includes(data.source) &&
    hasColumn(section, "storedAmount") &&
    !hasColumn(section, "amountBasis")
  ) {
    throw new WorksheetLayoutError("INVALID_FIELD", "Stored container amount requires visible source basis");
  }
}
function isUsdMovementSum(t: TableTotal): boolean {
  return (
    t.operation === "sum" &&
    ["debit", "credit"].includes(t.targetField) &&
    t.unit.kind === "currency" &&
    t.unit.code === "USD" &&
    t.unit.currencyField === "currency"
  );
}
function assertStatementShape(section: TemplateTable, data: ReportSourceResult): void {
  if (data.source !== "account-statement") return;
  if (
    section.filters.length ||
    !hasColumns(section, ["rowKind", "runningBalance", "currency"]) ||
    section.totals.some((t) => !isUsdMovementSum(t))
  ) {
    throw new WorksheetLayoutError(
      "INVALID_FIELD",
      "Statement requires complete chronological rows, visible balance basis and only USD movement sums"
    );
  }
}
function assertManualInputColumns(section: TemplateTable, data: ReportSourceResult): void {
  if (
    data.source === "manual-inputs" &&
    hasColumn(section, "amount") &&
    !hasColumns(section, ["inputKey", "kind", "currency", "unit", "revision"])
  ) {
    throw new WorksheetLayoutError("INVALID_FIELD", "Manual amounts require visible key, type, unit and revision");
  }
}

function fieldResolver(data: ReportSourceResult): FieldResolver {
  const descriptors = new Map(data.columns.map((column) => [column.key, column]));
  return (name) => {
    const column = descriptors.get(name);
    if (!column) throw new WorksheetLayoutError("INVALID_FIELD", "Table references an unavailable source field");
    return column;
  };
}
function assertFilterFieldsPresent(section: TemplateTable, data: ReportSourceResult): void {
  for (const filter of section.filters) {
    if (data.rows.some((row) => !Object.hasOwn(row, filter.field) || row[filter.field] === undefined)) {
      throw new WorksheetLayoutError("INVALID_FIELD", "Filter source field missing");
    }
  }
}

function manualTotalUnitsMismatch(t: SumTotal, rows: readonly ReportSourceRow[]): boolean {
  const unit = t.unit;
  if (t.targetField !== "amount") return true;
  if (unit.kind === "currency") return unit.currencyField !== "currency" || rows.some((r) => r.kind !== "money");
  return rows.some((r) => r.kind !== "quantity" || r.unit !== unit.label);
}
function assertManualInputRows(section: TemplateTable, rows: readonly ReportSourceRow[]): void {
  if (!rows.length) throw new WorksheetLayoutError("EMPTY_REQUIRED_TABLE", "Selected manual input unavailable");
  for (const t of section.totals) {
    if (t.operation === "sum" && manualTotalUnitsMismatch(t, rows))
      throw new WorksheetLayoutError("INVALID_TOTAL", "Manual input total requires explicit matching units");
  }
}

function assertLogisticsTotal(total: SumTotal, source: string): void {
  if (!LOGISTICS_SOURCES.includes(source) || !LOGISTICS_ESTIMATE_FIELDS.includes(total.targetField)) return;
  if (total.targetField === "storedAmount") {
    throw new WorksheetLayoutError(
      "INVALID_TOTAL",
      "Stored container amounts have different source bases; use explicit reviewed source-specific calculations"
    );
  }
  if (total.unit.kind !== "currency" || total.unit.code !== "USD" || total.unit.currencyField !== "feeCurrency") {
    throw new WorksheetLayoutError("INVALID_TOTAL", "Operational estimates require explicit USD fee currency");
  }
}
function fxCurrencyField(targetField: string): string | null {
  if (targetField === "closing") return "currency";
  return ["bookClosingUsd", "historicalBaseUsd"].includes(targetField) ? "bookCurrency" : null;
}
function assertFxTotal(total: SumTotal, source: string): void {
  if (source !== "account-fx-closing") return;
  const currencyField = fxCurrencyField(total.targetField);
  if (!currencyField || total.unit.kind !== "currency" || total.unit.currencyField !== currencyField) {
    throw new WorksheetLayoutError(
      "INVALID_TOTAL",
      "FX amounts require an explicit matching monetary basis and currency"
    );
  }
}
function assertSingleCurrency(total: SumTotal, rows: readonly ReportSourceRow[], field: FieldResolver): void {
  if (total.unit.kind !== "currency") return;
  const currency = total.unit;
  if (
    field(currency.currencyField).type !== "text" ||
    rows.some((row) => row[currency.currencyField] !== currency.code)
  ) {
    throw new WorksheetLayoutError("INVALID_TOTAL", "Missing or mixed currency in table total");
  }
}
function tableTotal(
  total: TableTotal,
  rows: readonly ReportSourceRow[],
  source: string,
  field: FieldResolver
): ReportCellValue {
  if (total.operation === "count") return rows.length;
  const column = field(total.targetField);
  assertLogisticsTotal(total, source);
  assertFxTotal(total, source);
  if (column.type !== "decimal" && column.type !== "integer") {
    throw new WorksheetLayoutError("INVALID_TOTAL", "Sum requires a numeric source field");
  }
  assertSingleCurrency(total, rows, field);
  // This is an explicitly configured same-unit column sum, not a canonical
  // accounting balance or a currency conversion. Publication must validate the unit.
  const sum = rows.reduce((acc, row) => acc.plus(decimal(row[total.targetField])), new ExactDecimal(0));
  return sum.toFixed();
}

export function prepareLayoutTable(section: TemplateTable, data: ReportSourceResult): PreparedTable {
  assertFxClosingColumns(section, data);
  assertLogisticsBasisColumn(section, data);
  assertStatementShape(section, data);
  assertManualInputColumns(section, data);
  const issues = tableFieldIssues(section, data.columns);
  if (issues.length) throw new WorksheetLayoutError("INVALID_FIELD", "Invalid table fields, filters or totals");
  const field = fieldResolver(data);
  const fields = section.columns.map((column) => field(column.field));
  assertFilterFieldsPresent(section, data);
  // No coercion: a decimal string is not a number; null is not empty text.
  const rows = data.rows.filter((row) => section.filters.every((filter) => row[filter.field] === filter.equals));
  if (data.source === "manual-inputs") assertManualInputRows(section, rows);
  if (!rows.length && !section.allowEmpty)
    throw new WorksheetLayoutError("EMPTY_REQUIRED_TABLE", "Required table has no matching records");
  const totals = new Map<string, ReportCellValue>();
  for (const total of section.totals) totals.set(total.targetField, tableTotal(total, rows, data.source, field));
  return {
    section,
    fields,
    rows,
    totals,
    height: 1 + Math.max(1, rows.length) + (totals.size ? 1 : 0),
    width: fields.length,
  };
}
