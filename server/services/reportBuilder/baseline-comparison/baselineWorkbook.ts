import Decimal from "decimal.js";
import { readBoundedWorkbookZip } from "../automation-grant/importZip";
import { inspectPackage } from "../automation-grant/importPackage";
import { child, children, parseXml, NS, REL } from "../automation-grant/importXml";
import { cellPosition } from "../automation-grant/importSheet";
import type { BaselineCellState, BaselineCheck } from "@shared/reportBuilder/baselineCommands";
type Location = BaselineCheck["original"];
export interface BaselineCell {
  state: BaselineCellState;
  value: string | null;
  formula: boolean;
}
const D = Decimal.clone({ precision: 100 });
const unavailable = (state: BaselineCellState, formula = false): BaselineCell => ({ state, value: null, formula });
const id = (location: Location) => JSON.stringify([location.sheet, location.address]);
const visible = (v: string | undefined) => v !== "1" && v !== "true";
type XmlElement = ReturnType<typeof parseXml>;
type PackageEntries = Map<string, Buffer>;
type PackageRelationships = ReturnType<typeof inspectPackage>["rels"];
interface BaselineSheet {
  rows: Map<number, XmlElement>;
  columns: XmlElement[];
}
const BASELINE_NUMBER = /^-?(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][+-]?\d{1,3})?$/;

function groupLocationsBySheet(locations: readonly Location[]): Map<string, Location[]> {
  const bySheet = new Map<string, Location[]>();
  for (const loc of locations) {
    cellPosition(loc.address);
    const group = bySheet.get(loc.sheet) ?? [];
    group.push(loc);
    bySheet.set(loc.sheet, group);
  }
  return bySheet;
}

function baselineRows(root: XmlElement): Map<number, XmlElement> {
  const rows = new Map<number, XmlElement>();
  for (const row of children(child(root, "sheetData") ?? root, "row")) {
    const n = Number(row.attrs.r);
    if (rows.has(n) || !Number.isSafeInteger(n) || n < 1 || n > 50000) throw Error("Invalid baseline row");
    rows.set(n, row);
  }
  return rows;
}

function readBaselineSheet(entries: PackageEntries, rels: PackageRelationships, sheet: XmlElement): BaselineSheet {
  const relation = rels.get(sheet.attrs["r:id"]);
  if (!relation || relation.external || relation.type !== REL + "/worksheet") throw Error("Invalid baseline worksheet");
  const root = parseXml(entries.get(relation.target));
  if (root.uri !== NS || root.name !== "worksheet") throw Error("Invalid baseline worksheet");
  const rows = baselineRows(root);
  return { rows, columns: children(child(root, "cols") ?? root, "col") };
}

function isHiddenCell(row: XmlElement | undefined, columns: XmlElement[], c: number): boolean {
  return (
    !visible(row?.attrs.hidden) ||
    columns.some((col) => Number(col.attrs.min) <= c && Number(col.attrs.max) >= c && !visible(col.attrs.hidden))
  );
}

function numericBaseline(value: string, formula: boolean): BaselineCell {
  if (value.length > 80 || !BASELINE_NUMBER.test(value)) return unavailable("non-numeric", formula);
  const n = new D(value);
  // Bound exponent and precision before formatting, never coerce null to zero.
  if (!n.isFinite() || n.abs().gte("1e30") || n.decimalPlaces() > 30) return unavailable("non-numeric", formula);
  return { state: "numeric", value: n.toFixed(), formula };
}

/** Classifies one cell by its cached `<v>` value; formulas are never evaluated. */
function readCellValueElement(cell: XmlElement): BaselineCell {
  const formula = !!child(cell, "f"),
    value = child(cell, "v")?.text;
  if (cell.attrs.t === "e") return unavailable("error", formula);
  if (formula && (value === undefined || value === "")) return unavailable("missing-formula-cache", true);
  if (cell.attrs.t !== undefined && cell.attrs.t !== "n") return unavailable("non-numeric", formula);
  if (value === undefined || value === "") return unavailable("missing", formula);
  return numericBaseline(value, formula);
}

function readBaselineLocation(sheet: BaselineSheet, loc: Location): BaselineCell {
  const [r, c] = cellPosition(loc.address);
  const row = sheet.rows.get(r);
  if (isHiddenCell(row, sheet.columns, c)) return unavailable("hidden");
  const candidates = row ? children(row, "c").filter((cell) => cell.attrs.r === loc.address) : [];
  if (candidates.length > 1) throw Error("Duplicate baseline cell");
  const cell = candidates[0];
  if (!cell) return unavailable("missing");
  return readCellValueElement(cell);
}

function setAll(result: Map<string, BaselineCell>, requested: Location[], state: BaselineCellState): void {
  for (const loc of requested) result.set(id(loc), unavailable(state));
}

function assertDefaultDateSystem(workbook: XmlElement): void {
  if (["1", "true"].includes(child(workbook, "workbookPr")?.attrs.date1904 ?? ""))
    throw Error("Unsupported baseline date system");
}

export function readBaselineCells(bytes: Buffer, locations: readonly Location[]): Map<string, BaselineCell> {
  if (!locations.length || locations.length > 100) throw Error("Comparison range limit");
  const entries = readBoundedWorkbookZip(bytes),
    { workbook, rels } = inspectPackage(entries);
  assertDefaultDateSystem(workbook);
  const sheets = children(child(workbook, "sheets") ?? workbook, "sheet");
  const result = new Map<string, BaselineCell>();
  for (const [sheetName, requested] of groupLocationsBySheet(locations)) {
    const matches = sheets.filter((s) => s.attrs.name === sheetName);
    if (matches.length !== 1) {
      setAll(result, requested, "missing");
      continue;
    }
    if ((matches[0].attrs.state ?? "visible") !== "visible") {
      setAll(result, requested, "hidden");
      continue;
    }
    const sheet = readBaselineSheet(entries, rels, matches[0]);
    for (const loc of requested) result.set(id(loc), readBaselineLocation(sheet, loc));
  }
  return result;
}
export function baselineCell(cells: ReadonlyMap<string, BaselineCell>, location: Location) {
  return cells.get(id(location)) ?? unavailable("missing");
}
