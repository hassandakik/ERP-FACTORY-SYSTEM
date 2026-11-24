import { SaxesParser, type SaxesTagNS } from "saxes";
import type { WorksheetPlan, PlannedWorksheet, CellRectangle } from "@shared/reportBuilder/worksheetLayout";
import { WORKSHEET_LAYOUT_LIMITS as L } from "@shared/reportBuilder/worksheetLayout";
import { readBoundedWorkbookZip } from "./importZip";
import { child, children, parseXml, NS, REL, PKG } from "./importXml";
import { cellPosition } from "./importSheet";
import { cellValue } from "./worksheetRenderer";
import { inspectPackage } from "./importPackage";
import { columnLetter } from "./formatWorksheet";
const fail = (): never => {
  throw Error("Generated workbook parity failed");
};
const addr = (row: number, column: number) => columnLetter(column) + row;
const mergeRef = (r: CellRectangle) => addr(r.top, r.left) + ":" + addr(r.bottom, r.right);
function expectedValue(cell: PlannedWorksheet["cells"][number]) {
  const value = cellValue(cell);
  return value instanceof Date ? value.getTime() / 86400000 + 25569 : value;
}
function verifySheet(bytes: Buffer | undefined, sheet: PlannedWorksheet, styleCount: number): number {
  if (!bytes) return fail();
  const expected = new Map(sheet.cells.map((cell) => [addr(cell.row, cell.column), expectedValue(cell)]));
  if (expected.size !== sheet.cells.length) return fail();
  const seen = new Set<string>(),
    merges = new Set<string>();
  const expectedMerges = new Set(sheet.merges.map(mergeRef));
  let current: { address: string; type: string; text: string; value: string; style: number } | null = null;
  let depth = 0,
    nodes = 0,
    leaf = "",
    lastRow = 0,
    row = 0,
    lastCol = 0;
  const stack: string[] = [];
  const parser = new SaxesParser({ xmlns: true });
  const attr = (tag: SaxesTagNS, name: string) =>
    Object.values(tag.attributes).find((a) => a.local === name && !a.uri)?.value;
  parser.on("doctype", fail);
  parser.on("error", fail);
  parser.on("opentag", (tag: SaxesTagNS) => {
    if (++depth > 64 || ++nodes > 1500000 || tag.uri !== NS) return fail();
    const parent = stack.at(-1);
    stack.push(tag.local);
    if (depth === 1 && tag.local !== "worksheet") return fail();
    if (
      [
        "f",
        "formula",
        "hyperlinks",
        "hyperlink",
        "drawing",
        "oleObjects",
        "controls",
        "extLst",
        "conditionalFormatting",
      ].includes(tag.local)
    )
      return fail();
    if ((tag.local === "row" || tag.local === "col") && ["1", "true"].includes(attr(tag, "hidden") ?? ""))
      return fail();
    if (tag.local === "row") {
      row = Number(attr(tag, "r"));
      lastCol = 0;
      if (parent !== "sheetData" || !Number.isSafeInteger(row) || row <= lastRow || row > L.rows) return fail();
      lastRow = row;
    }
    if (tag.local === "mergeCell") {
      const ref = attr(tag, "ref") ?? "";
      if (parent !== "mergeCells" || !expectedMerges.has(ref) || merges.has(ref)) return fail();
      merges.add(ref);
    }
    if (tag.local === "c") {
      const address = attr(tag, "r") ?? "",
        [r, c] = cellPosition(address),
        type = attr(tag, "t") ?? "n",
        style = Number(attr(tag, "s") ?? 0);
      if (
        parent !== "row" ||
        r !== row ||
        c <= lastCol ||
        current ||
        seen.has(address) ||
        seen.size >= L.occupiedCells ||
        !["n", "b", "inlineStr"].includes(type) ||
        !Number.isSafeInteger(style) ||
        style < 0 ||
        style >= styleCount
      )
        return fail();
      lastCol = c;
      seen.add(address);
      current = { address, type, text: "", value: "", style };
    } else if (current && (tag.local === "t" || tag.local === "v")) {
      if (
        (tag.local === "t" && (parent !== "is" || current.type !== "inlineStr")) ||
        (tag.local === "v" && (parent !== "c" || current.type === "inlineStr")) ||
        leaf
      )
        return fail();
      leaf = tag.local;
    }
  });
  const append = (text: string) => {
    if (!current) return;
    if (leaf === "t") {
      current.text += text;
      if (current.text.length > L.textChars * 7) return fail();
    } else if (leaf === "v") {
      current.value += text;
      if (current.value.length > 100) return fail();
    }
  };
  parser.on("text", append);
  parser.on("cdata", append);
  parser.on("closetag", (tag: SaxesTagNS) => {
    if (tag.local === "t" || tag.local === "v") leaf = "";
    if (tag.local === "c") {
      if (!current) return fail();
      let value: string | number | boolean | null = null;
      if (current.type === "inlineStr")
        value = current.text.replace(/_x([0-9a-fA-F]{4})_/g, (_, code: string) =>
          String.fromCharCode(parseInt(code, 16))
        );
      else if (current.type === "b") {
        if (!["0", "1"].includes(current.value)) return fail();
        value = current.value === "1";
      } else if (current.value) {
        if (
          !/^-?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(current.value) ||
          !Number.isFinite(Number(current.value))
        )
          return fail();
        value = Number(current.value);
      }
      if (expected.has(current.address)) {
        if (value !== expected.get(current.address)) return fail();
        expected.delete(current.address);
      } else if (value !== null) return fail();
      current = null;
      leaf = "";
    }
    stack.pop();
    depth--;
  });
  parser.write(new TextDecoder("utf-8", { fatal: true }).decode(bytes)).close();
  if (current || depth || expected.size || merges.size !== expectedMerges.size) return fail();
  return sheet.cells.length;
}
/** Independently decode all cells, not just the preview viewport. Compare
 * visible workbook identity, stored values and merge geometry to the plan.
 * No arbitrary formulas, external relationships or extra worksheet parts. */
export function verifyGeneratedWorkbook(bytes: Buffer, plan: WorksheetPlan): number {
  const entries = readBoundedWorkbookZip(bytes);
  const allowed = new Set([
    "[Content_Types].xml",
    "_rels/.rels",
    "xl/workbook.xml",
    "xl/_rels/workbook.xml.rels",
    "xl/styles.xml",
    "xl/theme/theme1.xml",
    ...plan.sheets.map((_, i) => "xl/worksheets/sheet" + (i + 1) + ".xml"),
  ]);
  if ([...entries.keys()].some((k) => !allowed.has(k))) return fail();
  inspectPackage(entries);
  const workbook = parseXml(entries.get("xl/workbook.xml")),
    styles = parseXml(entries.get("xl/styles.xml"));
  if (
    workbook.name !== "workbook" ||
    workbook.uri !== NS ||
    styles.name !== "styleSheet" ||
    styles.uri !== NS ||
    child(workbook, "definedNames") ||
    child(workbook, "externalReferences") ||
    ["1", "true"].includes(child(workbook, "workbookPr")?.attrs.date1904 ?? "")
  )
    return fail();
  const xfs = child(styles, "cellXfs");
  const styleCount = xfs ? children(xfs, "xf").length : 0;
  if (!styleCount || styleCount > 4096) return fail();
  const sheets = children(child(workbook, "sheets") ?? workbook, "sheet");
  if (sheets.length !== plan.sheets.length) return fail();
  const relationships = parseXml(entries.get("xl/_rels/workbook.xml.rels"));
  const rels = children(relationships, "Relationship", PKG);
  if (
    relationships.name !== "Relationships" ||
    relationships.uri !== PKG ||
    rels.length !== plan.sheets.length + 1 + (entries.has("xl/theme/theme1.xml") ? 1 : 0) ||
    new Set(rels.map((r) => r.attrs.Id)).size !== rels.length ||
    rels.some((r) => r.attrs.TargetMode === "External")
  )
    return fail();
  const root = parseXml(entries.get("_rels/.rels"));
  const rootRels = children(root, "Relationship", PKG);
  if (
    rootRels.length !== 1 ||
    rootRels[0].attrs.Type !== REL + "/officeDocument" ||
    rootRels[0].attrs.Target !== "xl/workbook.xml" ||
    rootRels[0].attrs.TargetMode === "External"
  )
    return fail();
  for (const [type, target] of [
    ["styles", "styles.xml"],
    ...(entries.has("xl/theme/theme1.xml") ? [["theme", "theme/theme1.xml"]] : []),
  ]) {
    if (rels.filter((r) => r.attrs.Type === REL + "/" + type && r.attrs.Target === target).length !== 1) return fail();
  }
  let checked = 0;
  for (const [i, sheet] of sheets.entries()) {
    const planSheet = plan.sheets[i],
      path = "worksheets/sheet" + (i + 1) + ".xml";
    const rel = rels.find((r) => r.attrs.Id === sheet.attrs["r:id"]);
    if (
      sheet.attrs.name !== planSheet.name ||
      (sheet.attrs.state ?? "visible") !== "visible" ||
      rel?.attrs.Type !== REL + "/worksheet" ||
      rel.attrs.Target !== path
    )
      return fail();
    checked += verifySheet(entries.get("xl/" + path), planSheet, styleCount);
    if (checked > L.occupiedCells) return fail();
  }
  return checked;
}
