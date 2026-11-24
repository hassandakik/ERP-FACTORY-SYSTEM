import Decimal from "decimal.js";
import { readBoundedWorkbookZip } from "./importZip";
import { inspectPackage } from "./importPackage";
import { child, children, parseXml, NS, REL } from "./importXml";
import { cellPosition } from "./importSheet";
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
export function readBaselineCells(bytes: Buffer, locations: readonly Location[]): Map<string, BaselineCell> {
  if (!locations.length || locations.length > 100) throw Error("Comparison range limit");
  const entries = readBoundedWorkbookZip(bytes),
    { workbook, rels } = inspectPackage(entries);
  if (["1", "true"].includes(child(workbook, "workbookPr")?.attrs.date1904 ?? ""))
    throw Error("Unsupported baseline date system");
  const sheets = children(child(workbook, "sheets") ?? workbook, "sheet");
  const result = new Map<string, BaselineCell>();
  const bySheet = new Map<string, Location[]>();
  for (const loc of locations) {
    cellPosition(loc.address);
    const group = bySheet.get(loc.sheet) ?? [];
    group.push(loc);
    bySheet.set(loc.sheet, group);
  }
  for (const [sheetName, requested] of bySheet) {
    const matches = sheets.filter((s) => s.attrs.name === sheetName);
    if (matches.length !== 1) {
      for (const loc of requested) result.set(id(loc), unavailable("missing"));
      continue;
    }
    const sheet = matches[0];
    if ((sheet.attrs.state ?? "visible") !== "visible") {
      for (const loc of requested) result.set(id(loc), unavailable("hidden"));
      continue;
    }
    const relation = rels.get(sheet.attrs["r:id"]);
    if (!relation || relation.external || relation.type !== REL + "/worksheet")
      throw Error("Invalid baseline worksheet");
    const root = parseXml(entries.get(relation.target));
    if (root.uri !== NS || root.name !== "worksheet") throw Error("Invalid baseline worksheet");
    const rows = new Map<number, ReturnType<typeof parseXml>>();
    for (const row of children(child(root, "sheetData") ?? root, "row")) {
      const n = Number(row.attrs.r);
      if (rows.has(n) || !Number.isSafeInteger(n) || n < 1 || n > 50000) throw Error("Invalid baseline row");
      rows.set(n, row);
    }
    const columns = children(child(root, "cols") ?? root, "col");
    for (const loc of requested) {
      const [r, c] = cellPosition(loc.address);
      const row = rows.get(r);
      if (
        !visible(row?.attrs.hidden) ||
        columns.some((col) => Number(col.attrs.min) <= c && Number(col.attrs.max) >= c && !visible(col.attrs.hidden))
      ) {
        result.set(id(loc), unavailable("hidden"));
        continue;
      }
      const candidates = row ? children(row, "c").filter((cell) => cell.attrs.r === loc.address) : [];
      if (candidates.length > 1) throw Error("Duplicate baseline cell");
      const cell = candidates[0];
      if (!cell) {
        result.set(id(loc), unavailable("missing"));
        continue;
      }
      const formula = !!child(cell, "f"),
        value = child(cell, "v")?.text;
      let answer: BaselineCell;
      if (cell.attrs.t === "e") answer = unavailable("error", formula);
      else if (formula && (value === undefined || value === "")) answer = unavailable("missing-formula-cache", true);
      else if (cell.attrs.t !== undefined && cell.attrs.t !== "n") answer = unavailable("non-numeric", formula);
      else if (value === undefined || value === "") answer = unavailable("missing", formula);
      else if (value.length > 80 || !/^-?(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][+-]?\d{1,3})?$/.test(value))
        answer = unavailable("non-numeric", formula);
      else {
        const n = new D(value);
        // Bound exponent and precision before formatting, never coerce null to zero.
        if (!n.isFinite() || n.abs().gte("1e30") || n.decimalPlaces() > 30)
          answer = unavailable("non-numeric", formula);
        else answer = { state: "numeric", value: n.toFixed(), formula };
      }
      result.set(id(loc), answer);
    }
  }
  return result;
}
export function baselineCell(cells: ReadonlyMap<string, BaselineCell>, location: Location) {
  return cells.get(id(location)) ?? unavailable("missing");
}
