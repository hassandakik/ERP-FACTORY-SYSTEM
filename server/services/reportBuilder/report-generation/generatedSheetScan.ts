import { SaxesParser, type SaxesTagNS } from "saxes";
import type { PlannedWorksheet, CellRectangle } from "@shared/reportBuilder/worksheetLayout";
import { WORKSHEET_LAYOUT_LIMITS as L } from "@shared/reportBuilder/worksheetLayout";
import { NS } from "../automation-grant/importXml";
import { cellPosition } from "../automation-grant/importSheet";
import { cellValue } from "../automation-grant/worksheetRenderer";
import { columnLetter } from "../automation-grant/formatWorksheet";

export function failParity(): never {
  throw Error("Generated workbook parity failed");
}
const fail = failParity;
const addr = (row: number, column: number) => columnLetter(column) + row;
const mergeRef = (r: CellRectangle) => addr(r.top, r.left) + ":" + addr(r.bottom, r.right);
const FORBIDDEN_TAGS = [
  "f",
  "formula",
  "hyperlinks",
  "hyperlink",
  "drawing",
  "oleObjects",
  "controls",
  "extLst",
  "conditionalFormatting",
];
const CELL_TYPES = ["n", "b", "inlineStr"];
function expectedValue(cell: PlannedWorksheet["cells"][number]) {
  const value = cellValue(cell);
  return value instanceof Date ? value.getTime() / 86400000 + 25569 : value;
}
const attr = (tag: SaxesTagNS, name: string) =>
  Object.values(tag.attributes).find((a) => a.local === name && !a.uri)?.value;

interface OpenCell {
  address: string;
  type: string;
  text: string;
  value: string;
  style: number;
}
/** Streaming scan state for one worksheet part. */
interface SheetScan {
  readonly expected: Map<string, ReturnType<typeof expectedValue>>;
  readonly expectedMerges: Set<string>;
  readonly seen: Set<string>;
  readonly merges: Set<string>;
  readonly stack: string[];
  readonly styleCount: number;
  current: OpenCell | null;
  depth: number;
  nodes: number;
  leaf: string;
  lastRow: number;
  row: number;
  lastCol: number;
}

function openRow(scan: SheetScan, tag: SaxesTagNS, parent: string | undefined) {
  scan.row = Number(attr(tag, "r"));
  scan.lastCol = 0;
  if (parent !== "sheetData" || !Number.isSafeInteger(scan.row) || scan.row <= scan.lastRow || scan.row > L.rows)
    fail();
  scan.lastRow = scan.row;
}

function openMergeCell(scan: SheetScan, tag: SaxesTagNS, parent: string | undefined) {
  const ref = attr(tag, "ref") ?? "";
  if (parent !== "mergeCells" || !scan.expectedMerges.has(ref) || scan.merges.has(ref)) fail();
  scan.merges.add(ref);
}

function validStyle(style: number, styleCount: number) {
  return Number.isSafeInteger(style) && style >= 0 && style < styleCount;
}

/** Cells sit directly in the current row, strictly left to right, once each, within the cell budget. */
function cellPlacementValid(
  scan: SheetScan,
  parent: string | undefined,
  [r, c]: readonly [number, number],
  address: string
) {
  return (
    parent === "row" &&
    r === scan.row &&
    c > scan.lastCol &&
    !scan.current &&
    !scan.seen.has(address) &&
    scan.seen.size < L.occupiedCells
  );
}

function openCell(scan: SheetScan, tag: SaxesTagNS, parent: string | undefined) {
  const address = attr(tag, "r") ?? "",
    [r, c] = cellPosition(address),
    type = attr(tag, "t") ?? "n",
    style = Number(attr(tag, "s") ?? 0);
  if (
    !cellPlacementValid(scan, parent, [r, c], address) ||
    !CELL_TYPES.includes(type) ||
    !validStyle(style, scan.styleCount)
  )
    fail();
  scan.lastCol = c;
  scan.seen.add(address);
  scan.current = { address, type, text: "", value: "", style };
}

function openCellLeaf(scan: SheetScan, current: OpenCell, local: string, parent: string | undefined) {
  if (
    (local === "t" && (parent !== "is" || current.type !== "inlineStr")) ||
    (local === "v" && (parent !== "c" || current.type === "inlineStr")) ||
    scan.leaf
  )
    fail();
  scan.leaf = local;
}

function rejectUnsafeTag(scan: SheetScan, tag: SaxesTagNS) {
  if (scan.depth === 1 && tag.local !== "worksheet") fail();
  if (FORBIDDEN_TAGS.includes(tag.local)) fail();
  if ((tag.local === "row" || tag.local === "col") && ["1", "true"].includes(attr(tag, "hidden") ?? "")) fail();
}

function openTag(scan: SheetScan, tag: SaxesTagNS) {
  if (++scan.depth > 64 || ++scan.nodes > 1500000 || tag.uri !== NS) fail();
  const parent = scan.stack.at(-1);
  scan.stack.push(tag.local);
  rejectUnsafeTag(scan, tag);
  if (tag.local === "row") openRow(scan, tag, parent);
  if (tag.local === "mergeCell") openMergeCell(scan, tag, parent);
  if (tag.local === "c") openCell(scan, tag, parent);
  else if (scan.current && (tag.local === "t" || tag.local === "v"))
    openCellLeaf(scan, scan.current, tag.local, parent);
}

function appendText(scan: SheetScan, text: string) {
  const current = scan.current;
  if (!current) return;
  if (scan.leaf === "t") {
    current.text += text;
    if (current.text.length > L.textChars * 7) fail();
  } else if (scan.leaf === "v") {
    current.value += text;
    if (current.value.length > 100) fail();
  }
}

/** Decode the stored value exactly as Excel would read it back; only n/b/inlineStr exist. */
function decodeCellValue(current: OpenCell): string | number | boolean | null {
  if (current.type === "inlineStr")
    return current.text.replace(/_x([0-9a-fA-F]{4})_/g, (_, code: string) => String.fromCharCode(parseInt(code, 16)));
  if (current.type === "b") {
    if (!["0", "1"].includes(current.value)) fail();
    return current.value === "1";
  }
  if (!current.value) return null;
  if (!/^-?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(current.value) || !Number.isFinite(Number(current.value)))
    fail();
  return Number(current.value);
}

function closeCell(scan: SheetScan) {
  const current = scan.current;
  if (!current) return fail();
  const value = decodeCellValue(current);
  if (scan.expected.has(current.address)) {
    if (value !== scan.expected.get(current.address)) fail();
    scan.expected.delete(current.address);
  } else if (value !== null) fail();
  scan.current = null;
  scan.leaf = "";
}

function closeTag(scan: SheetScan, tag: SaxesTagNS) {
  if (tag.local === "t" || tag.local === "v") scan.leaf = "";
  if (tag.local === "c") closeCell(scan);
  scan.stack.pop();
  scan.depth--;
}

function createSheetScan(sheet: PlannedWorksheet, styleCount: number): SheetScan {
  const expected = new Map(sheet.cells.map((cell) => [addr(cell.row, cell.column), expectedValue(cell)]));
  if (expected.size !== sheet.cells.length) fail();
  return {
    expected,
    expectedMerges: new Set(sheet.merges.map(mergeRef)),
    seen: new Set<string>(),
    merges: new Set<string>(),
    stack: [],
    styleCount,
    current: null,
    depth: 0,
    nodes: 0,
    leaf: "",
    lastRow: 0,
    row: 0,
    lastCol: 0,
  };
}

/** Stream one worksheet part and require every stored cell and merge to equal the plan. */
export function verifyGeneratedSheet(bytes: Buffer | undefined, sheet: PlannedWorksheet, styleCount: number): number {
  if (!bytes) return fail();
  const scan = createSheetScan(sheet, styleCount);
  const parser = new SaxesParser({ xmlns: true });
  const append = (text: string) => appendText(scan, text);
  parser.on("doctype", fail);
  parser.on("error", fail);
  parser.on("opentag", (tag: SaxesTagNS) => openTag(scan, tag));
  parser.on("text", append);
  parser.on("cdata", append);
  parser.on("closetag", (tag: SaxesTagNS) => closeTag(scan, tag));
  parser.write(new TextDecoder("utf-8", { fatal: true }).decode(bytes)).close();
  if (scan.current || scan.depth || scan.expected.size || scan.merges.size !== scan.expectedMerges.size) return fail();
  return sheet.cells.length;
}
