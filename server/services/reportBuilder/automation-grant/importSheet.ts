import { REPORT_IMPORT_LIMITS as L, invalid, limit } from "../importLimits";
import { NS, child, children, element, pick, XML_HEADER, type XmlNode } from "./importXml";

export interface ImportedCell {
  address: string;
  styleId: number;
  kind: "blank" | "literal" | "formula" | "error";
  formula?: string;
  formulaType?: string;
  sharedIndex?: string;
  formulaRange?: string;
  cachedError?: boolean;
  hasCachedValue?: boolean;
  hiddenRow?: boolean;
  hiddenColumn?: boolean;
  requiresSecurityReview?: boolean;
}
export interface ImportedSheet {
  key: string;
  name: string;
  originalIndex: number;
  usedRange: string | null;
  cells: ImportedCell[];
  merges: string[];
  conditionalFormats: {
    range: string;
    rules: { type: string; priority?: string; dxfId?: string; formulas: string[] }[];
  }[];
  rowBands: { firstRow: number; lastRow: number }[];
  autoFilter: string | null;
  tableRefs: string[];
  omittedFeatures: string[];
}

export function cellPosition(address: string): [number, number] {
  const m = /^([A-Z]{1,3})([1-9]\d{0,6})$/.exec(address);
  if (!m) return invalid();
  let col = 0;
  for (const ch of m[1]) col = col * 26 + ch.charCodeAt(0) - 64;
  const row = Number(m[2]);
  if (row > L.rows || col > L.columns) limit();
  return [row, col];
}
function rangeSize(ref: string): number {
  const [a, b = a, ...rest] = ref.split(":");
  if (rest.length) invalid();
  const [r1, c1] = cellPosition(a);
  const [r2, c2] = cellPosition(b);
  if (r2 < r1 || c2 < c1) invalid();
  return (r2 - r1 + 1) * (c2 - c1 + 1);
}
function boundedInteger(value: string | undefined, max: number, defaultValue?: number): number {
  if (value === undefined && defaultValue !== undefined) return defaultValue;
  if (!value || !/^\d+$/.test(value)) return invalid();
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n > max) limit();
  return n;
}
const rowAttrs = [
  "r",
  "s",
  "customFormat",
  "ht",
  "hidden",
  "customHeight",
  "outlineLevel",
  "collapsed",
  "thickTop",
  "thickBot",
];
const colAttrs = ["min", "max", "width", "style", "hidden", "bestFit", "customWidth", "outlineLevel", "collapsed"];
const viewAttrs = ["showGridLines", "showRowColHeaders", "zoomScale", "zoomScaleNormal", "rightToLeft", "view"];
const paneAttrs = ["xSplit", "ySplit", "topLeftCell", "activePane", "state"];

interface SheetScan {
  styleCount: number;
  hiddenColumns: { min: number; max: number }[];
  cells: ImportedCell[];
  rowBands: ImportedSheet["rowBands"];
  rows: string[];
}

const isHiddenFlag = (value: string | undefined) => value === "1" || value === "true";
const SECURITY_REVIEW_FORMULA = /\[|\||(?:HYPERLINK|WEBSERVICE|RTD|DDE|CALL|REGISTER\.ID|IMPORTXML|IMPORTDATA)\s*\(/i;

function hiddenColumnRanges(root: XmlNode): SheetScan["hiddenColumns"] {
  return children(child(root, "cols") ?? root, "col")
    .filter((c) => isHiddenFlag(c.attrs.hidden))
    .map((c) => ({ min: Number(c.attrs.min), max: Number(c.attrs.max) }));
}

function cellKind(cell: XmlNode, formula: XmlNode | undefined): ImportedCell["kind"] {
  const hasValue = !!(child(cell, "v") || child(cell, "is"));
  if (formula) return "formula";
  if (cell.attrs.t === "e") return "error";
  return hasValue ? "literal" : "blank";
}

function applyFormula(item: ImportedCell, cell: XmlNode, formula: XmlNode): void {
  if (formula.text.length > L.formulaChars) limit();
  item.formula = formula.text;
  item.formulaType = formula.attrs.t ?? "normal";
  item.sharedIndex = formula.attrs.si;
  item.formulaRange = formula.attrs.ref;
  item.cachedError = cell.attrs.t === "e";
  item.hasCachedValue = !!child(cell, "v")?.text;
  item.requiresSecurityReview = SECURITY_REVIEW_FORMULA.test(formula.text);
}

function inspectCell(scan: SheetScan, row: XmlNode, rowNumber: number, cell: XmlNode, previousCol: number) {
  const address = cell.attrs.r ?? "";
  const [r, c] = cellPosition(address);
  if (r !== rowNumber || c <= previousCol) invalid();
  const styleId = boundedInteger(cell.attrs.s, scan.styleCount - 1, 0);
  const formula = child(cell, "f");
  const kind = cellKind(cell, formula);
  const item: ImportedCell = {
    address,
    styleId,
    kind,
    ...(isHiddenFlag(row.attrs.hidden) ? { hiddenRow: true } : {}),
    ...(scan.hiddenColumns.some((col) => col.min <= c && col.max >= c) ? { hiddenColumn: true } : {}),
  };
  if (formula) applyFormula(item, cell, formula);
  scan.cells.push(item);
  if (scan.cells.length > L.cells) limit();
  // Keep only address and original style. No literal, formula, cached value,
  // hyperlink, comment, data validation or shared-string reference survives.
  const xml = element("c", { r: address, ...(styleId ? { s: String(styleId) } : {}) });
  return { column: c, populated: kind !== "blank", xml };
}

function extendRowBands(rowBands: ImportedSheet["rowBands"], rowNumber: number): void {
  const last = rowBands[rowBands.length - 1];
  if (last && last.lastRow === rowNumber - 1) last.lastRow = rowNumber;
  else rowBands.push({ firstRow: rowNumber, lastRow: rowNumber });
}

function inspectRow(scan: SheetScan, row: XmlNode, previousRow: number): number {
  const rowNumber = boundedInteger(row.attrs.r, L.rows);
  if (rowNumber <= previousRow) invalid();
  if (row.attrs.s !== undefined) boundedInteger(row.attrs.s, scan.styleCount - 1);
  const output: string[] = [];
  let previousCol = 0;
  let populated = false;
  for (const cell of children(row, "c")) {
    const inspected = inspectCell(scan, row, rowNumber, cell, previousCol);
    previousCol = inspected.column;
    if (inspected.populated) populated = true;
    output.push(inspected.xml);
  }
  if (populated) extendRowBands(scan.rowBands, rowNumber);
  scan.rows.push(element("row", pick(row, rowAttrs), output.join("")));
  return rowNumber;
}

function inspectRows(root: XmlNode, styleCount: number): SheetScan {
  const scan: SheetScan = { styleCount, hiddenColumns: hiddenColumnRanges(root), cells: [], rowBands: [], rows: [] };
  let previousRow = 0;
  for (const row of children(child(root, "sheetData") ?? root, "row")) previousRow = inspectRow(scan, row, previousRow);
  return scan;
}

function validatedMerges(root: XmlNode): string[] {
  const merges = children(child(root, "mergeCells") ?? root, "mergeCell").map((n) => n.attrs.ref);
  let mergeArea = 0;
  for (const ref of merges) {
    if (!ref) invalid();
    mergeArea += rangeSize(ref);
    if (mergeArea > L.mergeCells) limit();
  }
  return merges;
}

function sanitizedColumns(root: XmlNode, styleCount: number): string[] {
  return children(child(root, "cols") ?? root, "col").map((col) => {
    // Range metadata is compact even for full-width defaults. Actual
    // populated cells and merge expansion retain their tighter limits.
    const min = boundedInteger(col.attrs.min, 16384);
    const max = boundedInteger(col.attrs.max, 16384);
    if (!min || max < min) invalid();
    if (col.attrs.style !== undefined) boundedInteger(col.attrs.style, styleCount - 1);
    return element("col", pick(col, colAttrs));
  });
}

function sheetViewsXml(root: XmlNode): string {
  const view = child(child(root, "sheetViews") ?? root, "sheetView");
  const pane = view && child(view, "pane");
  if (pane?.attrs.topLeftCell) cellPosition(pane.attrs.topLeftCell);
  if (!view) return "";
  return element(
    "sheetViews",
    {},
    element(
      "sheetView",
      { ...pick(view, viewAttrs), workbookViewId: "0" },
      pane ? element("pane", pick(pane, paneAttrs)) : ""
    )
  );
}

function boundedFormulaText(formula: XmlNode): string {
  if (formula.text.length > L.formulaChars) limit();
  return formula.text;
}

function readConditionalFormats(root: XmlNode): ImportedSheet["conditionalFormats"] {
  return children(root, "conditionalFormatting").map((node) => ({
    range: node.attrs.sqref ?? "",
    rules: children(node, "cfRule").map((rule) => ({
      type: rule.attrs.type ?? "unknown",
      priority: rule.attrs.priority,
      dxfId: rule.attrs.dxfId,
      formulas: children(rule, "formula").map(boundedFormulaText),
    })),
  }));
}

const OMITTED_SHEET_FEATURES = [
  "drawing",
  "legacyDrawing",
  "hyperlinks",
  "dataValidations",
  "extLst",
  "tableParts",
  "conditionalFormatting",
  "headerFooter",
];

function omittedSheetFeatures(root: XmlNode): string[] {
  return [...new Set(root.children.filter((n) => OMITTED_SHEET_FEATURES.includes(n.name)).map((n) => n.name))];
}

const optionalElement = (node: XmlNode | undefined, name: string, keys: string[]) =>
  node ? element(name, pick(node, keys)) : "";

function mergeCellsXml(merges: string[]): string {
  if (!merges.length) return "";
  return element(
    "mergeCells",
    { count: String(merges.length) },
    merges.map((ref) => element("mergeCell", { ref })).join("")
  );
}

function worksheetBodyXml(root: XmlNode, parts: { views: string; cols: string[]; rows: string[]; merges: string[] }) {
  return (
    parts.views +
    optionalElement(child(root, "sheetFormatPr"), "sheetFormatPr", [
      "defaultColWidth",
      "defaultRowHeight",
      "baseColWidth",
      "customHeight",
      "zeroHeight",
    ]) +
    (parts.cols.length ? element("cols", {}, parts.cols.join("")) : "") +
    element("sheetData", {}, parts.rows.join("")) +
    mergeCellsXml(parts.merges) +
    optionalElement(child(root, "pageMargins"), "pageMargins", ["left", "right", "top", "bottom", "header", "footer"]) +
    optionalElement(child(root, "pageSetup"), "pageSetup", [
      "paperSize",
      "orientation",
      "scale",
      "fitToWidth",
      "fitToHeight",
      "firstPageNumber",
      "useFirstPageNumber",
    ])
  );
}

export function inspectSheet(
  root: XmlNode,
  identity: Pick<ImportedSheet, "key" | "name" | "originalIndex">,
  styleCount: number
) {
  if (root.name !== "worksheet" || root.uri !== NS) invalid();
  const { cells, rowBands, rows } = inspectRows(root, styleCount);
  const merges = validatedMerges(root);
  const cols = sanitizedColumns(root, styleCount);
  const views = sheetViewsXml(root);
  const sheet: ImportedSheet = {
    ...identity,
    usedRange: child(root, "dimension")?.attrs.ref ?? null,
    cells,
    merges,
    conditionalFormats: readConditionalFormats(root),
    rowBands,
    autoFilter: child(root, "autoFilter")?.attrs.ref ?? null,
    tableRefs: children(child(root, "tableParts") ?? root, "tablePart").map((n) => n.attrs["r:id"] ?? ""),
    omittedFeatures: omittedSheetFeatures(root),
  };
  const body = worksheetBodyXml(root, { views, cols, rows, merges });
  return { sheet, xml: XML_HEADER + element("worksheet", { xmlns: NS }, body) };
}
