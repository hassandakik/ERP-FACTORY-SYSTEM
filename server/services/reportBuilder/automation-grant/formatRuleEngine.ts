import Decimal from "decimal.js";
import type { FormattingRule, StylePatch } from "@shared/reportBuilder/worksheetFormatting";
import type { PlannedCell, SectionRange } from "@shared/reportBuilder/worksheetLayout";
import type { ReportCellValue } from "@shared/reportBuilder/dataSources";
import { WorksheetLayoutError } from "@shared/reportBuilder/worksheetLayout";

function blank(value: ReportCellValue): boolean {
  return value === null || value === "";
}

const isNumericType = (type: PlannedCell["type"]) => type === "decimal" || type === "integer";
type OrderedOperator = "gt" | "gte" | "lt" | "lte";
const ORDER_TESTS: Record<OrderedOperator, (order: number) => boolean> = {
  gt: (order) => order > 0,
  gte: (order) => order >= 0,
  lt: (order) => order < 0,
  lte: (order) => order <= 0,
};

/** Decimal equality is numeric; other equality is typed and exact. */
function cellEquals(source: PlannedCell, expected: string | number | boolean): boolean {
  const value = source.value;
  if (isNumericType(source.type)) {
    if (!/^-?\d+(\.\d+)?$/.test(String(expected)))
      throw new WorksheetLayoutError("FORMAT_CONFIG", "Numeric rule requires a number");
    return new Decimal(String(value)).eq(String(expected));
  }
  if (typeof value !== typeof expected)
    throw new WorksheetLayoutError("FORMAT_CONFIG", "Rule type does not match cell type");
  return value === expected;
}

function orderedMatch(source: PlannedCell, condition: FormattingRule["condition"]): boolean {
  if (!isNumericType(source.type))
    throw new WorksheetLayoutError("FORMAT_CONFIG", "Ordered rule requires numeric field");
  if (
    condition.operator !== "gt" &&
    condition.operator !== "gte" &&
    condition.operator !== "lt" &&
    condition.operator !== "lte"
  ) {
    throw new WorksheetLayoutError("FORMAT_CONFIG", "Invalid numeric rule");
  }
  return ORDER_TESTS[condition.operator](new Decimal(String(source.value)).cmp(condition.value));
}

export function matchesFormattingRule(rule: FormattingRule, source: PlannedCell): boolean {
  const { condition } = rule;
  const value = source.value;
  if (condition.operator === "blank") return blank(value);
  if (condition.operator === "notBlank") return !blank(value);
  if (blank(value)) return false;
  if (condition.operator === "eq" || condition.operator === "ne") {
    const equal = cellEquals(source, condition.value);
    return condition.operator === "eq" ? equal : !equal;
  }
  return orderedMatch(source, condition);
}

export function conditionalPatch(
  rules: readonly FormattingRule[],
  section: SectionRange,
  row: number,
  column: number,
  lookup: (row: number, column: number) => PlannedCell | undefined
): Partial<StylePatch> {
  for (const rule of rules) {
    if (rule.sectionKey !== section.key) continue;
    if (rule.field && section.columns.find((c) => c.field === rule.field)?.column !== column) continue;
    const conditionColumn = section.columns.find((c) => c.field === rule.conditionField);
    const source = conditionColumn && lookup(row, conditionColumn.column);
    if (!source) throw new WorksheetLayoutError("FORMAT_CONFIG", "Missing rule source cell");
    if (matchesFormattingRule(rule, source)) return rule.style;
  }
  return {};
}
