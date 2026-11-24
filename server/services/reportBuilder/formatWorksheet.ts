import { DEFAULT_UNIVERSAL_EXCEL_APPEARANCE } from "@shared/universal-excel/design";
import type { ImportedStyleSample, StylePatch, FormattingRule } from "@shared/reportBuilder/worksheetFormatting";
import {
  WorksheetLayoutError,
  type PlannedWorksheet,
  type PlannedCell,
  type SectionRange,
  type CellRectangle,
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
function safeRuleTypes(rules: readonly FormattingRule[], section: SectionRange) {
  for (const rule of rules.filter((r) => r.sectionKey === section.key)) {
    const col = section.columns.find((c) => c.field === rule.conditionField);
    if (!col || (rule.field && !section.columns.some((c) => c.field === rule.field))) fail("Unknown rule field");
    const condition = rule.condition;
    if (condition.operator === "blank" || condition.operator === "notBlank") continue;
    if (!("value" in condition)) fail("Missing rule value");
    const numeric = col.type === "decimal" || col.type === "integer";
    if (["gt", "gte", "lt", "lte"].includes(condition.operator) && !numeric)
      fail("Ordered rule requires numeric field");
    if (numeric && !/^-?\d+(\.\d+)?$/.test(String(condition.value))) fail("Invalid numeric rule");
    if (!numeric && typeof condition.value !== (col.type === "boolean" ? "boolean" : "string"))
      fail("Rule type mismatch");
  }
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

export function formatWorksheet(sheet: PlannedWorksheet, styles: StyleRegistry, source?: SourceStyleSheet): string {
  const config = sheet.formatting;
  const samples = new Map(config?.imported?.samples.map((s) => [s.sectionKey, s]) ?? []);
  const explicitWidths = new Map(config?.columnWidths.map((v) => [v.column, v.width]) ?? []);
  const explicitHeights = new Map(config?.rowHeights.map((v) => [v.row, v.height]) ?? []);
  const widths = new Map(explicitWidths);
  const heights = new Map(explicitHeights);
  const data = new Map(sheet.cells.map((c) => [key(c.row, c.column), c]));
  const rows = new Map<number, { column: number; xml: string }[]>();
  const lookup = (row: number, column: number) => data.get(key(row, column));
  let occupied = 0;
  for (const section of sheet.sections) {
    const sample = samples.get(section.key);
    if (source && !sample) fail("Every imported section requires a style sample");
    if (sample && !validateStyleSampleWidth(sample, section.bounds.right - section.bounds.left + 1))
      fail("Style column mapping width mismatch");
    safeRuleTypes(config?.rules ?? [], section);
    if (source && sample) {
      if (
        ((section.kind === "label" || section.kind === "formula") && !sample.labelRow) ||
        ((section.kind === "table" || section.kind === "financial") &&
          (!sample.headerRow || !sample.detailRows?.length || (section.footer && !sample.footerRow)))
      )
        fail("Incomplete imported style sample");
    }
    const checkedSamples = new Set<string>();
    for (let row = section.bounds.top; row <= section.bounds.bottom; row++) {
      const role = roleAt(section, row);
      const sr = source && sample ? sampleRow(sample, section, role, row) : 0;
      if (source && sample) {
        setDimension(heights, row, source.rows.get(sr)?.attrs.ht, 409, explicitHeights);
        const mappedColumns =
          sample.sourceColumns ??
          Array.from({ length: section.bounds.right - section.bounds.left + 1 }, (_, i) => sample.sourceColumn + i);
        const region = { top: sr, bottom: sr, left: Math.min(...mappedColumns), right: Math.max(...mappedColumns) };
        // Source merges cannot silently change the planned geometry. A label or
        // empty row may inherit an exactly matching horizontal merge.
        const sampleKey = role + ":" + sr;
        if (!checkedSamples.has(sampleKey)) {
          for (const merge of source.merges) {
            const intersects =
              sr >= merge.top && sr <= merge.bottom && mappedColumns.some((c) => c >= merge.left && c <= merge.right);
            const contiguous = mappedColumns.every((c, i) => c === mappedColumns[0] + i);
            if (
              intersects &&
              !sample.flattenSourceMerges &&
              !((role === "label" || role === "empty") && contiguous && rangeRef(region) === rangeRef(merge))
            ) {
              fail("Imported sample intersects an unsupported merged region");
            }
          }
          checkedSamples.add(sampleKey);
        }
      }
      for (let col = section.bounds.left; col <= section.bounds.right; col++) {
        if (++occupied > 250000) throw new WorksheetLayoutError("FORMAT_LIMIT", "Worksheet style budget exceeded");
        const cell = lookup(row, col);
        const sc = sample
          ? (sample.sourceColumns?.[col - section.bounds.left] ?? sample.sourceColumn + col - section.bounds.left)
          : 0;
        if (source && sample && sc > 512) fail("Style sample outside supported columns");
        const base = source && sample ? sourceStyleId(source, sr, sc, sample.allowDefaultStyle) : 0;
        if (source && sample) setDimension(widths, col, sourceColumn(source, sc)?.attrs.width, 255, explicitWidths);
        let patch: Partial<StylePatch> = source ? {} : defaultStyle(role, cell);
        for (const item of config?.overrides ?? []) {
          if (
            item.sectionKey === section.key &&
            (item.role === "all" || item.role === role) &&
            (!item.field || section.columns.find((c) => c.field === item.field)?.column === col)
          )
            patch = { ...patch, ...item.style };
        }
        if (role === "detail")
          patch = { ...patch, ...conditionalPatch(config?.rules ?? [], section, row, col, lookup) };
        const style = styles.variant(base, patch);
        const value = valueXml(cell);
        const output = rows.get(row) ?? [];
        output.push({
          column: col,
          xml: element(
            "c",
            { r: address(row, col), ...(style ? { s: String(style) } : {}), ...value.attrs },
            value.body
          ),
        });
        rows.set(row, output);
      }
    }
  }
  for (const row of heights.keys()) if (!rows.has(row)) rows.set(row, []);
  const sheetData = element(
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
  const cols = widths.size
    ? element(
        "cols",
        {},
        [...widths.entries()]
          .sort(([a], [b]) => a - b)
          .map(([c, width]) =>
            element("col", { min: String(c), max: String(c), width: String(width), customWidth: "1" })
          )
          .join("")
      )
    : "";
  const merges = sheet.merges.length
    ? element(
        "mergeCells",
        { count: String(sheet.merges.length) },
        sheet.merges.map((r) => element("mergeCell", { ref: rangeRef(r) })).join("")
      )
    : "";
  const preserve = source && config?.imported?.preserveSheetSettings;
  const setting = (name: string) => {
    const node = preserve && child(source!.root, name);
    return node ? formatTree(node, NS) : "";
  };
  const format = preserve && child(source!.root, "sheetFormatPr");
  const formatXml = format
    ? element("sheetFormatPr", pick(format, ["defaultColWidth", "defaultRowHeight", "baseColWidth", "customHeight"]))
    : "";
  // Only selected dimensions are relocated. Hidden source rows/columns and
  // unmapped merges are not copied, so new data cannot be silently hidden.
  const body =
    setting("sheetViews") + formatXml + cols + sheetData + merges + setting("pageMargins") + setting("pageSetup");
  return XML_HEADER + element("worksheet", { xmlns: NS }, body);
}
