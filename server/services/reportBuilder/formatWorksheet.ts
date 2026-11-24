import { DEFAULT_UNIVERSAL_EXCEL_APPEARANCE } from "@shared/universal-excel/design";
import type { ImportedStyleSample, StylePatch, FormattingRule } from "@shared/reportBuilder/worksheetFormatting";
import {
  WorksheetLayoutError,
  type PlannedWorksheet,
  type PlannedCell,
  type SectionRange,
  type CellRectangle,
  type ColumnRange,
} from "@shared/reportBuilder/worksheetLayout";
import { sourceColumn, sourceStyleId, type SourceStyleSheet } from "./importedStyleSource";
import { conditionalPatch } from "./formatRuleEngine";
import { StyleRegistry } from "./styleRegistry";
import { child, element, formatTree, NS, pick, XML_HEADER } from "./importXml";
import { cellValue } from "./worksheetRenderer";
import { validateStyleSampleWidth } from "@shared/reportBuilder/importReview";

type Role = PlannedCell["role"];
const key = (r: number, c: number) => r + ":" + c;
const contains = (r: CellRectangle | null, row: number) => !!r && row >= r.top && row <= r.bottom;
const palette = DEFAULT_UNIVERSAL_EXCEL_APPEARANCE.palette;
const hex = (argb: string) => "#" + argb.slice(2);
function fail(message: string): never {
  throw new WorksheetLayoutError("FORMAT_CONFIG", message);
}

export function columnLetter(column: number): string {
  let result = "";
  for (let n = column; n > 0; n = Math.floor((n - 1) / 26)) result = String.fromCharCode(65 + ((n - 1) % 26)) + result;
  return result;
}
const address = (row: number, col: number) => columnLetter(col) + row;
const rangeRef = (r: CellRectangle) => address(r.top, r.left) + ":" + address(r.bottom, r.right);
function roleAt(section: SectionRange, row: number): Role {
  if (section.kind !== "table" && section.kind !== "financial") return "label";
  if (contains(section.header, row)) return "header";
  if (contains(section.footer, row)) return "footer";
  if (contains(section.empty, row)) return "empty";
  return "detail";
}
function sampleRow(sample: ImportedStyleSample, section: SectionRange, role: Role, row: number): number {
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
    case "detail":
      source = sample.detailRows?.[(row - section.data!.top) % sample.detailRows.length];
      break;
  }
  return source ?? fail("Missing imported style sample row");
}
function defaultStyle(role: Role, cell?: PlannedCell): Partial<StylePatch> {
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
function setDimension(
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
function safeRuleTypes(rules: readonly FormattingRule[], section: SectionRange) {
  for (const rule of rules.filter((r) => r.sectionKey === section.key)) assertSafeRule(rule, section);
}
function valueXml(cell: PlannedCell | undefined): { attrs: Record<string, string>; body: string } {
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

type Formatting = NonNullable<PlannedWorksheet["formatting"]>;
type StyleOverride = Formatting["overrides"][number];
interface FormatContext {
  readonly styles: StyleRegistry;
  readonly source: SourceStyleSheet | undefined;
  readonly config: Formatting | undefined;
  readonly rules: readonly FormattingRule[];
  readonly samples: Map<string, ImportedStyleSample>;
  readonly explicitWidths: Map<number, number>;
  readonly explicitHeights: Map<number, number>;
  readonly widths: Map<number, number>;
  readonly heights: Map<number, number>;
  readonly rows: Map<number, { column: number; xml: string }[]>;
  readonly lookup: (row: number, column: number) => PlannedCell | undefined;
  occupied: number;
}
interface RowContext {
  readonly section: SectionRange;
  readonly sample: ImportedStyleSample | undefined;
  readonly role: Role;
  readonly row: number;
  /** Source sample row, or 0 when no imported style source applies. */
  readonly sr: number;
}

function createFormatContext(sheet: PlannedWorksheet, styles: StyleRegistry, source?: SourceStyleSheet): FormatContext {
  const config = sheet.formatting;
  const explicitWidths = new Map(config?.columnWidths.map((v) => [v.column, v.width]) ?? []);
  const explicitHeights = new Map(config?.rowHeights.map((v) => [v.row, v.height]) ?? []);
  const data = new Map(sheet.cells.map((c) => [key(c.row, c.column), c]));
  return {
    styles,
    source,
    config,
    rules: config?.rules ?? [],
    samples: new Map(config?.imported?.samples.map((s) => [s.sectionKey, s]) ?? []),
    explicitWidths,
    explicitHeights,
    widths: new Map(explicitWidths),
    heights: new Map(explicitHeights),
    rows: new Map(),
    lookup: (row, column) => data.get(key(row, column)),
    occupied: 0,
  };
}

function tableSampleIncomplete(section: SectionRange, sample: ImportedStyleSample): boolean {
  return !sample.headerRow || !sample.detailRows?.length || (!!section.footer && !sample.footerRow);
}
function assertCompleteSample(section: SectionRange, sample: ImportedStyleSample): void {
  const labelLike = section.kind === "label" || section.kind === "formula";
  const tableLike = section.kind === "table" || section.kind === "financial";
  if ((labelLike && !sample.labelRow) || (tableLike && tableSampleIncomplete(section, sample)))
    fail("Incomplete imported style sample");
}
function validatedSectionSample(ctx: FormatContext, section: SectionRange): ImportedStyleSample | undefined {
  const sample = ctx.samples.get(section.key);
  if (ctx.source && !sample) fail("Every imported section requires a style sample");
  if (sample && !validateStyleSampleWidth(sample, section.bounds.right - section.bounds.left + 1))
    fail("Style column mapping width mismatch");
  safeRuleTypes(ctx.rules, section);
  if (ctx.source && sample) assertCompleteSample(section, sample);
  return sample;
}

function mappedSourceColumns(section: SectionRange, sample: ImportedStyleSample): number[] {
  return (
    sample.sourceColumns ??
    Array.from({ length: section.bounds.right - section.bounds.left + 1 }, (_, i) => sample.sourceColumn + i)
  );
}
/** Source merges cannot silently change the planned geometry. A label or
 * empty row may inherit an exactly matching horizontal merge. */
function assertSupportedSampleMerges(
  source: SourceStyleSheet,
  sample: ImportedStyleSample,
  role: Role,
  sr: number,
  mappedColumns: number[]
): void {
  const region = { top: sr, bottom: sr, left: Math.min(...mappedColumns), right: Math.max(...mappedColumns) };
  const contiguous = mappedColumns.every((c, i) => c === mappedColumns[0] + i);
  const inheritable = (role === "label" || role === "empty") && contiguous;
  for (const merge of source.merges) {
    const intersects =
      sr >= merge.top && sr <= merge.bottom && mappedColumns.some((c) => c >= merge.left && c <= merge.right);
    if (intersects && !sample.flattenSourceMerges && !(inheritable && rangeRef(region) === rangeRef(merge)))
      fail("Imported sample intersects an unsupported merged region");
  }
}
function importedSampleRow(
  ctx: FormatContext,
  source: SourceStyleSheet,
  sample: ImportedStyleSample,
  at: Omit<RowContext, "sample" | "sr">,
  checkedSamples: Set<string>
): number {
  const sr = sampleRow(sample, at.section, at.role, at.row);
  setDimension(ctx.heights, at.row, source.rows.get(sr)?.attrs.ht, 409, ctx.explicitHeights);
  const sampleKey = at.role + ":" + sr;
  if (!checkedSamples.has(sampleKey)) {
    assertSupportedSampleMerges(source, sample, at.role, sr, mappedSourceColumns(at.section, sample));
    checkedSamples.add(sampleKey);
  }
  return sr;
}

function importedBaseStyle(ctx: FormatContext, at: RowContext, col: number): number {
  const { source } = ctx;
  const { sample, section } = at;
  if (!source || !sample) return 0;
  const sc = sample.sourceColumns?.[col - section.bounds.left] ?? sample.sourceColumn + col - section.bounds.left;
  if (sc > 512) fail("Style sample outside supported columns");
  const base = sourceStyleId(source, at.sr, sc, sample.allowDefaultStyle);
  setDimension(ctx.widths, col, sourceColumn(source, sc)?.attrs.width, 255, ctx.explicitWidths);
  return base;
}
function overrideApplies(item: StyleOverride, at: RowContext, col: number): boolean {
  return (
    item.sectionKey === at.section.key &&
    (item.role === "all" || item.role === at.role) &&
    (!item.field || at.section.columns.find((c) => c.field === item.field)?.column === col)
  );
}
function cellPatch(ctx: FormatContext, at: RowContext, col: number, cell: PlannedCell | undefined) {
  let patch: Partial<StylePatch> = ctx.source ? {} : defaultStyle(at.role, cell);
  for (const item of ctx.config?.overrides ?? []) {
    if (overrideApplies(item, at, col)) patch = { ...patch, ...item.style };
  }
  if (at.role === "detail") patch = { ...patch, ...conditionalPatch(ctx.rules, at.section, at.row, col, ctx.lookup) };
  return patch;
}
function renderCell(ctx: FormatContext, at: RowContext, col: number): void {
  if (++ctx.occupied > 250000) throw new WorksheetLayoutError("FORMAT_LIMIT", "Worksheet style budget exceeded");
  const cell = ctx.lookup(at.row, col);
  const base = importedBaseStyle(ctx, at, col);
  const style = ctx.styles.variant(base, cellPatch(ctx, at, col, cell));
  const value = valueXml(cell);
  const output = ctx.rows.get(at.row) ?? [];
  output.push({
    column: col,
    xml: element("c", { r: address(at.row, col), ...(style ? { s: String(style) } : {}), ...value.attrs }, value.body),
  });
  ctx.rows.set(at.row, output);
}
function formatSection(ctx: FormatContext, section: SectionRange): void {
  const sample = validatedSectionSample(ctx, section);
  const checkedSamples = new Set<string>();
  for (let row = section.bounds.top; row <= section.bounds.bottom; row++) {
    const role = roleAt(section, row);
    const sr =
      ctx.source && sample ? importedSampleRow(ctx, ctx.source, sample, { section, role, row }, checkedSamples) : 0;
    const at: RowContext = { section, sample, role, row, sr };
    for (let col = section.bounds.left; col <= section.bounds.right; col++) renderCell(ctx, at, col);
  }
}

function sheetDataXml(ctx: FormatContext): string {
  const { rows, heights } = ctx;
  for (const row of heights.keys()) if (!rows.has(row)) rows.set(row, []);
  return element(
    "sheetData",
    {},
    [...rows.entries()]
      .sort(([a], [b]) => a - b)
      .map(([r, cells]) =>
        element(
          "row",
          { r: String(r), ...(heights.has(r) ? { ht: String(heights.get(r)), customHeight: "1" } : {}) },
          cells
            .sort((a, b) => a.column - b.column)
            .map((c) => c.xml)
            .join("")
        )
      )
      .join("")
  );
}
function colsXml(widths: Map<number, number>): string {
  if (!widths.size) return "";
  return element(
    "cols",
    {},
    [...widths.entries()]
      .sort(([a], [b]) => a - b)
      .map(([c, width]) => element("col", { min: String(c), max: String(c), width: String(width), customWidth: "1" }))
      .join("")
  );
}
function mergesXml(merges: readonly CellRectangle[]): string {
  if (!merges.length) return "";
  return element(
    "mergeCells",
    { count: String(merges.length) },
    merges.map((r) => element("mergeCell", { ref: rangeRef(r) })).join("")
  );
}

export function formatWorksheet(sheet: PlannedWorksheet, styles: StyleRegistry, source?: SourceStyleSheet): string {
  const ctx = createFormatContext(sheet, styles, source);
  for (const section of sheet.sections) formatSection(ctx, section);
  const sheetData = sheetDataXml(ctx);
  const cols = colsXml(ctx.widths);
  const merges = mergesXml(sheet.merges);
  const preservedRoot = source && ctx.config?.imported?.preserveSheetSettings ? source.root : undefined;
  const setting = (name: string) => {
    const node = preservedRoot && child(preservedRoot, name);
    return node ? formatTree(node, NS) : "";
  };
  const format = preservedRoot && child(preservedRoot, "sheetFormatPr");
  const formatXml = format
    ? element("sheetFormatPr", pick(format, ["defaultColWidth", "defaultRowHeight", "baseColWidth", "customHeight"]))
    : "";
  // Only selected dimensions are relocated. Hidden source rows/columns and
  // unmapped merges are not copied, so new data cannot be silently hidden.
  const body =
    setting("sheetViews") + formatXml + cols + sheetData + merges + setting("pageMargins") + setting("pageSetup");
  return XML_HEADER + element("worksheet", { xmlns: NS }, body);
}
