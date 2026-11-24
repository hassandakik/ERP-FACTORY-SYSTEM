import { REPORT_IMPORT_LIMITS as L, invalid, limit } from "./importLimits";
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

export function inspectSheet(
  root: XmlNode,
  identity: Pick<ImportedSheet, "key" | "name" | "originalIndex">,
  styleCount: number
) {
  if (root.name !== "worksheet" || root.uri !== NS) invalid();
  const cells: ImportedCell[] = [];
  const rowBands: ImportedSheet["rowBands"] = [];
  const rows: string[] = [];
  let previousRow = 0;
  const hiddenColumns = children(child(root, "cols") ?? root, "col")
    .filter((c) => c.attrs.hidden === "1" || c.attrs.hidden === "true")
    .map((c) => ({ min: Number(c.attrs.min), max: Number(c.attrs.max) }));
  for (const row of children(child(root, "sheetData") ?? root, "row")) {
    const number = boundedInteger(row.attrs.r, L.rows);
    if (number <= previousRow) invalid();
    previousRow = number;
    if (row.attrs.s !== undefined) boundedInteger(row.attrs.s, styleCount - 1);
    const output: string[] = [];
    let previousCol = 0;
    let populated = false;
    for (const cell of children(row, "c")) {
      const address = cell.attrs.r ?? "";
      const [r, c] = cellPosition(address ?? "");
      if (r !== number || c <= previousCol) invalid();
      previousCol = c;
      const styleId = boundedInteger(cell.attrs.s, styleCount - 1, 0);
      const formula = child(cell, "f");
      const hasValue = !!(child(cell, "v") || child(cell, "is"));
      const kind = formula ? "formula" : cell.attrs.t === "e" ? "error" : hasValue ? "literal" : "blank";
      const item: ImportedCell = {
        address,
        styleId,
        kind,
        ...(row.attrs.hidden === "1" || row.attrs.hidden === "true" ? { hiddenRow: true } : {}),
        ...(hiddenColumns.some((col) => col.min <= c && col.max >= c) ? { hiddenColumn: true } : {}),
      };
      if (formula) {
        if (formula.text.length > L.formulaChars) limit();
        item.formula = formula.text;
        item.formulaType = formula.attrs.t ?? "normal";
        item.sharedIndex = formula.attrs.si;
        item.formulaRange = formula.attrs.ref;
        item.cachedError = cell.attrs.t === "e";
        item.hasCachedValue = !!child(cell, "v")?.text;
        item.requiresSecurityReview =
          /\[|\||(?:HYPERLINK|WEBSERVICE|RTD|DDE|CALL|REGISTER\.ID|IMPORTXML|IMPORTDATA)\s*\(/i.test(formula.text);
      }
      cells.push(item);
      if (cells.length > L.cells) limit();
      if (kind !== "blank") populated = true;
      // Keep only address and original style. No literal, formula, cached value,
      // hyperlink, comment, data validation or shared-string reference survives.
      output.push(element("c", { r: address, ...(styleId ? { s: String(styleId) } : {}) }));
    }
    if (populated) {
      const last = rowBands[rowBands.length - 1];
      if (last && last.lastRow === number - 1) last.lastRow = number;
      else rowBands.push({ firstRow: number, lastRow: number });
    }
    rows.push(element("row", pick(row, rowAttrs), output.join("")));
  }
  const merges = children(child(root, "mergeCells") ?? root, "mergeCell").map((n) => n.attrs.ref);
  let mergeArea = 0;
  for (const ref of merges) {
    if (!ref) invalid();
    mergeArea += rangeSize(ref);
    if (mergeArea > L.mergeCells) limit();
  }
  const cols = children(child(root, "cols") ?? root, "col").map((col) => {
    // Range metadata is compact even for full-width defaults. Actual
    // populated cells and merge expansion retain their tighter limits.
    const min = boundedInteger(col.attrs.min, 16384);
    const max = boundedInteger(col.attrs.max, 16384);
    if (!min || max < min) invalid();
    if (col.attrs.style !== undefined) boundedInteger(col.attrs.style, styleCount - 1);
    return element("col", pick(col, colAttrs));
  });
  const view = child(child(root, "sheetViews") ?? root, "sheetView");
  const pane = view && child(view, "pane");
  if (pane?.attrs.topLeftCell) cellPosition(pane.attrs.topLeftCell);
  const views = view
    ? element(
        "sheetViews",
        {},
        element(
          "sheetView",
          { ...pick(view, viewAttrs), workbookViewId: "0" },
          pane ? element("pane", pick(pane, paneAttrs)) : ""
        )
      )
    : "";
  const format = child(root, "sheetFormatPr");
  const margins = child(root, "pageMargins");
  const setup = child(root, "pageSetup");
  const conditionalFormats = children(root, "conditionalFormatting").map((node) => ({
    range: node.attrs.sqref ?? "",
    rules: children(node, "cfRule").map((rule) => ({
      type: rule.attrs.type ?? "unknown",
      priority: rule.attrs.priority,
      dxfId: rule.attrs.dxfId,
      formulas: children(rule, "formula").map((formula) => {
        if (formula.text.length > L.formulaChars) limit();
        return formula.text;
      }),
    })),
  }));
  const omittedFeatures = root.children
    .filter((n) =>
      [
        "drawing",
        "legacyDrawing",
        "hyperlinks",
        "dataValidations",
        "extLst",
        "tableParts",
        "conditionalFormatting",
        "headerFooter",
      ].includes(n.name)
    )
    .map((n) => n.name);
  const sheet: ImportedSheet = {
    ...identity,
    usedRange: child(root, "dimension")?.attrs.ref ?? null,
    cells,
    merges,
    conditionalFormats,
    rowBands,
    autoFilter: child(root, "autoFilter")?.attrs.ref ?? null,
    tableRefs: children(child(root, "tableParts") ?? root, "tablePart").map((n) => n.attrs["r:id"] ?? ""),
    omittedFeatures: [...new Set(omittedFeatures)],
  };
  const body =
    views +
    (format
      ? element(
          "sheetFormatPr",
          pick(format, ["defaultColWidth", "defaultRowHeight", "baseColWidth", "customHeight", "zeroHeight"])
        )
      : "") +
    (cols.length ? element("cols", {}, cols.join("")) : "") +
    element("sheetData", {}, rows.join("")) +
    (merges.length
      ? element(
          "mergeCells",
          { count: String(merges.length) },
          merges.map((ref) => element("mergeCell", { ref })).join("")
        )
      : "") +
    (margins ? element("pageMargins", pick(margins, ["left", "right", "top", "bottom", "header", "footer"])) : "") +
    (setup
      ? element(
          "pageSetup",
          pick(setup, [
            "paperSize",
            "orientation",
            "scale",
            "fitToWidth",
            "fitToHeight",
            "firstPageNumber",
            "useFirstPageNumber",
          ])
        )
      : "");
  return { sheet, xml: XML_HEADER + element("worksheet", { xmlns: NS }, body) };
}
