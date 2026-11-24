import { createHash } from "node:crypto";
import { WorksheetLayoutError, type CellRectangle } from "@shared/reportBuilder/worksheetLayout";
import { readBoundedWorkbookZip } from "./importZip";
import { inspectPackage } from "./importPackage";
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

export function readStyleSource(artifact: PrivateLayoutArtifact) {
  if (
    !Buffer.isBuffer(artifact.bytes) ||
    !/^[a-f0-9]{64}$/.test(artifact.sha256) ||
    createHash("sha256").update(artifact.bytes).digest("hex") !== artifact.sha256
  )
    return fail();
  const entries = readBoundedWorkbookZip(artifact.bytes);
  const { workbook, rels, styleCount, styleXml, themeXml } = inspectPackage(entries);
  // Only the layout-only package from Phase 7 is accepted. The output is
  // rebuilt independently; raw source parts, values, links and caches never pass through.
  for (const part of entries.keys()) {
    if (
      !/^(?:\[Content_Types\]\.xml|_rels\/\.rels|xl\/(?:workbook\.xml|_rels\/workbook\.xml\.rels|styles\.xml|theme\/theme1\.xml|worksheets\/sheet[1-9]\d*\.xml))$/.test(
        part
      )
    )
      return fail();
  }
  const sheets = new Map<string, SourceStyleSheet>();
  for (const descriptor of children(child(workbook, "sheets") ?? workbook, "sheet")) {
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
    const root = parseXml(entries.get(relation.target));
    if (root.name !== "worksheet" || root.uri !== NS) return fail();
    const rows = new Map<number, XmlNode>();
    const cellStyles = new Map<string, number>();
    for (const row of children(child(root, "sheetData") ?? root, "row")) {
      const r = index(row.attrs.r, 50000);
      if (!r || rows.has(r)) return fail();
      rows.set(r, row);
      for (const cell of children(row, "c")) {
        const [rr, c] = cellPosition(cell.attrs.r ?? "");
        if (
          rr !== r ||
          cell.children.length ||
          cell.text.trim() ||
          cell.attrs.t !== undefined ||
          cellStyles.has(key(r, c))
        )
          return fail();
        cellStyles.set(key(r, c), index(cell.attrs.s ?? "0", styleCount - 1));
      }
    }
    const columns = children(child(root, "cols") ?? root, "col");
    const merges = children(child(root, "mergeCells") ?? root, "mergeCell").map((m) => {
      const parts = (m.attrs.ref ?? "").split(":");
      if (parts.length !== 2) return fail();
      const [top, left] = cellPosition(parts[0]);
      const [bottom, right] = cellPosition(parts[1]);
      if (bottom < top || right < left) return fail();
      return { top, left, bottom, right };
    });
    sheets.set(name, { root, rows, columns, cellStyles, merges });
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
