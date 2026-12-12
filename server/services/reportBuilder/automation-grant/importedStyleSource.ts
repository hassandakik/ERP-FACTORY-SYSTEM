import { createHash } from "node:crypto";
import { WorksheetLayoutError, type CellRectangle } from "@shared/reportBuilder/worksheetLayout";
import { readBoundedWorkbookZip } from "./importZip";
import { inspectPackage, type Relationship } from "./importPackage";
import { cellPosition } from "./importSheet";
import { NS, REL, child, children, parseXml, type XmlNode } from "./importXml";

export interface PrivateLayoutArtifact {
  /** Expected digest and bytes from authorized private artifact storage. */
  bytes: Buffer;
  sha256: string;
}
export interface SourceStyleSheet {
  root: XmlNode;
  cellStyles: Map<string, number>;
  rows: Map<number, XmlNode>;
  columns: XmlNode[];
  merges: CellRectangle[];
}
const fail = (): never => {
  throw new WorksheetLayoutError("FORMAT_CONFIG", "Invalid or unavailable imported layout");
};
const key = (row: number, column: number) => row + ":" + column;
function index(raw: string | undefined, max: number): number {
  if (raw === undefined || !/^\d+$/.test(raw)) return fail();
  const n = Number(raw);
  if (!Number.isSafeInteger(n) || n < 0 || n > max) return fail();
  return n;
}

const LAYOUT_ONLY_PART =
  /^(?:\[Content_Types\]\.xml|_rels\/\.rels|xl\/(?:workbook\.xml|_rels\/workbook\.xml\.rels|styles\.xml|theme\/theme1\.xml|worksheets\/sheet[1-9]\d*\.xml))$/;

function assertArtifactDigest(artifact: PrivateLayoutArtifact): void {
  if (
    !Buffer.isBuffer(artifact.bytes) ||
    !/^[a-f0-9]{64}$/.test(artifact.sha256) ||
    createHash("sha256").update(artifact.bytes).digest("hex") !== artifact.sha256
  )
    fail();
}

function assertLayoutOnlyParts(entries: Map<string, Buffer>): void {
  for (const part of entries.keys()) {
    if (!LAYOUT_ONLY_PART.test(part)) fail();
  }
}

function readSourceCell(cell: XmlNode, r: number, cellStyles: Map<string, number>, styleCount: number): void {
  const [rr, c] = cellPosition(cell.attrs.r ?? "");
  if (rr !== r || cell.children.length || cell.text.trim() || cell.attrs.t !== undefined || cellStyles.has(key(r, c)))
    fail();
  cellStyles.set(key(r, c), index(cell.attrs.s ?? "0", styleCount - 1));
}

function readSourceRows(root: XmlNode, styleCount: number) {
  const rows = new Map<number, XmlNode>();
  const cellStyles = new Map<string, number>();
  for (const row of children(child(root, "sheetData") ?? root, "row")) {
    const r = index(row.attrs.r, 50000);
    if (!r || rows.has(r)) return fail();
    rows.set(r, row);
    for (const cell of children(row, "c")) readSourceCell(cell, r, cellStyles, styleCount);
  }
  return { rows, cellStyles };
}

function readSourceMerge(m: XmlNode): CellRectangle {
  const parts = (m.attrs.ref ?? "").split(":");
  if (parts.length !== 2) return fail();
  const [top, left] = cellPosition(parts[0]);
  const [bottom, right] = cellPosition(parts[1]);
  if (bottom < top || right < left) return fail();
  return { top, left, bottom, right };
}

function readSourceSheet(root: XmlNode, styleCount: number): SourceStyleSheet {
  if (root.name !== "worksheet" || root.uri !== NS) return fail();
  const { rows, cellStyles } = readSourceRows(root, styleCount);
  const columns = children(child(root, "cols") ?? root, "col");
  const merges = children(child(root, "mergeCells") ?? root, "mergeCell").map(readSourceMerge);
  return { root, rows, columns, cellStyles, merges };
}

function visibleWorksheetPart(
  descriptor: XmlNode,
  rels: Map<string, Relationship>,
  sheets: Map<string, SourceStyleSheet>
): { name: string; target: string } {
  const name = descriptor.attrs.name;
  const relation = rels.get(descriptor.attrs["r:id"]);
  if (
    !name ||
    sheets.has(name) ||
    (descriptor.attrs.state ?? "visible") !== "visible" ||
    relation?.type !== REL + "/worksheet" ||
    relation.external
  )
    return fail();
  return { name, target: relation.target };
}

export function readStyleSource(artifact: PrivateLayoutArtifact) {
  assertArtifactDigest(artifact);
  const entries = readBoundedWorkbookZip(artifact.bytes);
  const { workbook, rels, styleCount, styleXml, themeXml } = inspectPackage(entries);
  // Only the layout-only package from Phase 7 is accepted. The output is
  // rebuilt independently; raw source parts, values, links and caches never pass through.
  assertLayoutOnlyParts(entries);
  const sheets = new Map<string, SourceStyleSheet>();
  for (const descriptor of children(child(workbook, "sheets") ?? workbook, "sheet")) {
    const { name, target } = visibleWorksheetPart(descriptor, rels, sheets);
    sheets.set(name, readSourceSheet(parseXml(entries.get(target)), styleCount));
  }
  return { styleXml, themeXml, sheets, styleCount };
}
export function sourceColumn(sheet: SourceStyleSheet, column: number): XmlNode | undefined {
  return sheet.columns.find((c) => Number(c.attrs.min) <= column && Number(c.attrs.max) >= column);
}
export function sourceStyleId(sheet: SourceStyleSheet, row: number, column: number, allowDefault: boolean): number {
  const explicit = sheet.cellStyles.get(key(row, column));
  if (explicit !== undefined) return explicit;
  const r = sheet.rows.get(row);
  const col = sourceColumn(sheet, column);
  const fallback = r?.attrs.s ?? col?.attrs.style;
  if (fallback !== undefined) return index(fallback, 4095);
  if (allowDefault) return 0;
  throw new WorksheetLayoutError(
    "FORMAT_CONFIG",
    "Style sample cell missing; select a sample or explicitly permit default style"
  );
}
