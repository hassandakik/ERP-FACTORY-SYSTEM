// Extracted from ./formatWorksheet.ts
import { DEFAULT_UNIVERSAL_EXCEL_APPEARANCE } from "@shared/universal-excel/design";
import type { ImportedStyleSample, StylePatch, FormattingRule } from "@shared/reportBuilder/worksheetFormatting";
import {
  WorksheetLayoutError,
  type PlannedCell,
  type SectionRange,
  type CellRectangle,
  type ColumnRange,
} from "@shared/reportBuilder/worksheetLayout";
import { element } from "./importXml";
import { cellValue } from "./worksheetRenderer";
import { defined } from "@shared/defined";

export type Role = PlannedCell["role"];
export const key = (r: number, c: number) => r + ":" + c;
const contains = (r: CellRectangle | null, row: number) => !!r && row >= r.top && row <= r.bottom;
const palette = DEFAULT_UNIVERSAL_EXCEL_APPEARANCE.palette;
const hex = (argb: string) => "#" + argb.slice(2);
export function fail(message: string): never {
  throw new WorksheetLayoutError("FORMAT_CONFIG", message);
}

export function columnLetter(column: number): string {
  let result = "";
  for (let n = column; n > 0; n = Math.floor((n - 1) / 26)) result = String.fromCharCode(65 + ((n - 1) % 26)) + result;
  return result;
}
export const address = (row: number, col: number) => columnLetter(col) + row;
export const rangeRef = (r: CellRectangle) => address(r.top, r.left) + ":" + address(r.bottom, r.right);
export function roleAt(section: SectionRange, row: number): Role {
  if (section.kind !== "table" && section.kind !== "financial") return "label";
  if (contains(section.header, row)) return "header";
  if (contains(section.footer, row)) return "footer";
  if (contains(section.empty, row)) return "empty";
  return "detail";
}
export function sampleRow(sample: ImportedStyleSample, section: SectionRange, role: Role, row: number): number {
  let source: number | undefined;
  switch (role) {
    case "label":
      source = sample.labelRow;
      break;
    case "header":
      source = sample.headerRow;
      break;
    case "footer":
      source = sample.footerRow;
      break;
    case "empty":
      source = sample.emptyRow ?? sample.detailRows?.[0];
      break;
    case "detail": {
      const detailRows = sample.detailRows;
      source = detailRows?.[(row - defined(section.data, "section data range").top) % detailRows.length];
      break;
    }
  }
  return source ?? fail("Missing imported style sample row");
}
export function defaultStyle(role: Role, cell?: PlannedCell): Partial<StylePatch> {
  const type = cell?.type;
  const patch: Partial<StylePatch> =
    type === "date"
      ? { numberFormat: "date" }
      : type === "integer"
        ? { numberFormat: "integer" }
        : type === "decimal"
          ? { numberFormat: "decimal" }
          : {};
  if (role === "header")
    return { ...patch, fill: hex(palette.primary), fontColor: hex(palette.onPrimary), bold: true, wrapText: true };
  if (role === "footer") return { ...patch, fill: hex(palette.grandTotal), bold: true };
  if (role === "label") return { ...patch, bold: true };
  return patch;
}
export function setDimension(
  map: Map<number, number>,
  index: number,
  raw: string | undefined,
  max: number,
  explicit: Map<number, number>
) {
  if (explicit.has(index) || raw === undefined) return;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0 || value > max) fail("Invalid imported row height or column width");
  if (map.has(index) && map.get(index) !== value)
    fail("Conflicting imported dimensions; configure an explicit worksheet dimension");
  map.set(index, value);
}
type RuleCondition = FormattingRule["condition"];
const ORDERED_OPERATORS = ["gt", "gte", "lt", "lte"];
function assertRuleValueType(condition: Exclude<RuleCondition, { operator: "blank" | "notBlank" }>, col: ColumnRange) {
  const numeric = col.type === "decimal" || col.type === "integer";
  if (ORDERED_OPERATORS.includes(condition.operator) && !numeric) fail("Ordered rule requires numeric field");
  if (numeric && !/^-?\d+(\.\d+)?$/.test(String(condition.value))) fail("Invalid numeric rule");
  if (!numeric && typeof condition.value !== (col.type === "boolean" ? "boolean" : "string"))
    fail("Rule type mismatch");
}
function assertSafeRule(rule: FormattingRule, section: SectionRange): void {
  const col = section.columns.find((c) => c.field === rule.conditionField);
  if (!col || (rule.field && !section.columns.some((c) => c.field === rule.field))) fail("Unknown rule field");
  const condition = rule.condition;
  if (condition.operator === "blank" || condition.operator === "notBlank") return;
  if (!("value" in condition)) fail("Missing rule value");
  assertRuleValueType(condition, col);
}
export function safeRuleTypes(rules: readonly FormattingRule[], section: SectionRange) {
  for (const rule of rules.filter((r) => r.sectionKey === section.key)) assertSafeRule(rule, section);
}
export function valueXml(cell: PlannedCell | undefined): { attrs: Record<string, string>; body: string } {
  const value = cell && cellValue(cell);
  if (value == null) return { attrs: {}, body: "" };
  if (typeof value === "string") {
    // Excel interprets literal _xHHHH_ sequences as escapes; protect them.
    const literal = value.replace(/_x[0-9a-fA-F]{4}_/g, (s) => "_x005F_" + s.slice(1));
    const body = literal.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\r/g, "&#13;");
    return { attrs: { t: "inlineStr" }, body: element("is", {}, element("t", { "xml:space": "preserve" }, body)) };
  }
  if (value instanceof Date) return { attrs: {}, body: element("v", {}, String(value.getTime() / 86400000 + 25569)) };
  if (typeof value === "boolean") return { attrs: { t: "b" }, body: element("v", {}, value ? "1" : "0") };
  if (typeof value === "number") return { attrs: {}, body: element("v", {}, String(value)) };
  return fail("Unexpected executable cell value");
}
