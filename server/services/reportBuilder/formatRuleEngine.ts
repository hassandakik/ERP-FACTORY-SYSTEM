import Decimal from "decimal.js";
import type { FormattingRule, StylePatch } from "@shared/reportBuilder/worksheetFormatting";
import type { PlannedCell, SectionRange } from "@shared/reportBuilder/worksheetLayout";
import type { ReportCellValue } from "@shared/reportBuilder/dataSources";
import { WorksheetLayoutError } from "@shared/reportBuilder/worksheetLayout";

function blank(value: ReportCellValue): boolean {
  return value === null || value === "";
}

export function matchesFormattingRule(rule: FormattingRule, source: PlannedCell): boolean {
  const { condition } = rule;
  const value = source.value;
  if (condition.operator === "blank") return blank(value);
  if (condition.operator === "notBlank") return !blank(value);
  if (blank(value)) return false;
  if (condition.operator === "eq" || condition.operator === "ne") {
    // Decimal equality is numeric; other equality is typed and exact.
    let equal: boolean;
    if (source.type === "decimal" || source.type === "integer") {
      if (!/^-?\d+(\.\d+)?$/.test(String(condition.value)))
        throw new WorksheetLayoutError("FORMAT_CONFIG", "Numeric rule requires a number");
      equal = new Decimal(String(value)).eq(String(condition.value));
    } else {
      if (typeof value !== typeof condition.value)
        throw new WorksheetLayoutError("FORMAT_CONFIG", "Rule type does not match cell type");
      equal = value === condition.value;
    }
    return condition.operator === "eq" ? equal : !equal;
  }
  if (source.type !== "decimal" && source.type !== "integer")
    throw new WorksheetLayoutError("FORMAT_CONFIG", "Ordered rule requires numeric field");
  if (
    condition.operator !== "gt" &&
    condition.operator !== "gte" &&
    condition.operator !== "lt" &&
    condition.operator !== "lte"
  ) {
    throw new WorksheetLayoutError("FORMAT_CONFIG", "Invalid numeric rule");
  }
  const order = new Decimal(String(value)).cmp(condition.value);
  return condition.operator === "gt"
    ? order > 0
    : condition.operator === "gte"
      ? order >= 0
      : condition.operator === "lt"
        ? order < 0
        : order <= 0;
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
