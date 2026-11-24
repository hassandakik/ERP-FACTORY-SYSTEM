import type { ReportSourceColumn, ReportCellValue } from "./dataSources";
import type { TemplateTable } from "./templateDefinition";

export function filterMatchesType(column: ReportSourceColumn, value: ReportCellValue): boolean {
  if (value === null) return column.nullable;
  switch (column.type) {
    case "integer":
      return typeof value === "number" && Number.isSafeInteger(value);
    case "boolean":
      return typeof value === "boolean";
    case "decimal":
      return typeof value === "string" && /^-?\d+(\.\d+)?$/.test(value);
    case "date":
      return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
    default:
      return typeof value === "string";
  }
}

export function tableFieldIssues(table: TemplateTable, columns: readonly ReportSourceColumn[]): string[] {
  const fields = new Map(columns.map((column) => [column.key, column]));
  const issues = new Set<string>();
  for (const column of table.columns) if (!fields.has(column.field)) issues.add("UNKNOWN_SOURCE_FIELD");
  for (const filter of table.filters) {
    const column = fields.get(filter.field);
    if (!column) issues.add("UNKNOWN_SOURCE_FIELD");
    else if (!filterMatchesType(column, filter.equals)) issues.add("INVALID_FILTER_TYPE");
  }
  for (const total of table.totals) addTotalFieldIssues(total, fields, issues);
  return [...issues];
}

const NUMERIC_TOTAL_TYPES: readonly string[] = ["integer", "decimal"];

function addTotalFieldIssues(
  total: TemplateTable["totals"][number],
  fields: ReadonlyMap<string, ReportSourceColumn>,
  issues: Set<string>
): void {
  const column = fields.get(total.targetField);
  if (!column) {
    issues.add("UNKNOWN_SOURCE_FIELD");
    return;
  }
  const numeric = NUMERIC_TOTAL_TYPES.includes(column.type);
  if (total.operation === "count") {
    if (!numeric) issues.add("INVALID_TOTAL_TYPE");
    return;
  }
  if (!numeric) issues.add("INVALID_TOTAL_TYPE");
  if (total.unit.kind === "currency" && fields.get(total.unit.currencyField)?.type !== "text")
    issues.add("INVALID_CURRENCY_FIELD");
}
