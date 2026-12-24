import Decimal from "decimal.js";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import type { FormulaInstruction, FormulaUnit } from "../shared/reportBuilder/formulaDefinition";
import type { TemplateTable } from "../shared/reportBuilder/templateDefinition";
import type {
  PlannedCell,
  PlannedWorksheet,
  SectionRange,
  WorksheetPlan,
} from "../shared/reportBuilder/worksheetLayout";
import { CONTENT, DRAW, NS, PKG, REL } from "../server/services/reportBuilder/automation-grant/importXml";
import {
  applyArithmetic,
  boundedAmount,
  checked,
} from "../server/services/reportBuilder/report-generation/formulaArithmetic";
import {
  evaluateTableReference,
  type TableReference,
} from "../server/services/reportBuilder/report-generation/formulaTableReferences";
import { verifyGeneratedSheet } from "../server/services/reportBuilder/report-generation/generatedSheetScan";
import { verifyGeneratedWorkbook } from "../server/services/reportBuilder/report-generation/qualityWorkbook";
import { readGeneratedPreview } from "../server/services/reportBuilder/report-run-read/reportPreviewReader";

const usd: FormulaUnit = { kind: "currency", code: "USD" };
const value = (amount: string | number, unit: FormulaUnit = usd) => ({ amount: new Decimal(amount), unit });
const code = (name: string) => expect.objectContaining({ code: name });

describe("formula arithmetic", () => {
  const values = new Map([
    ["a", value("10.25")],
    ["b", value("-4")],
    ["zero", value(0)],
    ["rate", value("3", { kind: "scalar" })],
  ]);
  const run = (node: FormulaInstruction) => {
    const result = applyArithmetic(node, values);
    return [result.amount.toFixed(), result.unit.kind];
  };
  it("adds, subtracts, multiplies, divides, negates and rounds half up", () => {
    const pair = { key: "x", left: "a", right: "b" };
    expect(run({ ...pair, op: "add" })).toEqual(["6.25", "currency"]);
    expect(run({ ...pair, op: "subtract" })).toEqual(["14.25", "currency"]);
    expect(run({ ...pair, op: "multiply", right: "rate" })).toEqual(["30.75", "currency"]);
    expect(run({ ...pair, op: "divide", right: "rate", scale: 4 })).toEqual(["3.4167", "currency"]);
    expect(run({ ...pair, op: "divide", scale: 1 })).toEqual(["-2.6", "scalar"]);
    expect(run({ key: "x", op: "negate", input: "a" })).toEqual(["-10.25", "currency"]);
    expect(run({ key: "x", op: "abs", input: "b" })).toEqual(["4", "currency"]);
    expect(run({ key: "x", op: "round", input: "a", scale: 1 })).toEqual(["10.3", "currency"]);
  });
  it.each<["eq" | "ne" | "lt" | "lte" | "gt" | "gte", string, string, string]>([
    ["eq", "-4", "-4", "10.25"],
    ["ne", "10.25", "10.25", "-4"],
    ["lt", "-4", "10.25", "-4"],
    ["lte", "-4", "10.25", "10.25"],
    ["gt", "10.25", "-4", "-4"],
    ["gte", "10.25", "-4", "10.25"],
  ])("chooses a branch for %s when greater, lower and equal", (comparison, greater, lower, equal) => {
    const pick = (left: string, right: string) =>
      run({ key: "x", op: "if", left, right, comparison, whenTrue: "a", whenFalse: "b" })[0];
    expect(pick("a", "b")).toBe(greater);
    expect(pick("b", "a")).toBe(lower);
    expect(pick("a", "a")).toBe(equal);
  });
  it("refuses division by zero, mixed units and unusable numbers", () => {
    expect(() => run({ key: "x", op: "divide", left: "a", right: "zero", scale: 2 })).toThrow(code("FORMULA_VALUE"));
    expect(() => run({ key: "x", op: "add", left: "a", right: "rate" })).toThrow(code("FORMULA_UNIT"));
    expect(() => run({ key: "x", op: "abs", input: "gone" })).toThrow(code("FORMULA_UNIT"));
    expect(() => run({ key: "x", op: "constant", value: "1", unit: usd })).toThrow(code("FORMULA_UNIT"));
    for (const raw of [null, "", "1e3", true, "9".repeat(61)])
      expect(() => boundedAmount(raw)).toThrow(code("FORMULA_VALUE"));
    expect(() => checked(new Decimal("1e61"), usd)).toThrow(code("FORMULA_LIMIT"));
    expect(() => checked(new Decimal(Infinity), usd)).toThrow(code("FORMULA_LIMIT"));
  });
});

const area = { top: 2, bottom: 4, left: 1, right: 2 };
const range: SectionRange = {
  key: "t",
  kind: "table",
  originalAnchor: { row: 1, column: 1 },
  bounds: { ...area, top: 1, bottom: 5 },
  header: { ...area, top: 1, bottom: 1 },
  data: area,
  empty: null,
  footer: { ...area, top: 5, bottom: 5 },
  rowCount: 3,
  columns: [
    { field: "amount", type: "decimal", column: 2, data: area },
    { field: "name", type: "text", column: 1, data: area },
  ],
  recordIdentities: [
    { companyId: 1, recordId: 7, accountKind: "ledger" },
    { companyId: 1, recordId: 7, accountKind: "bank" },
    { companyId: 2, recordId: 8 },
  ],
};

describe("table references in formulas", () => {
  const table: TemplateTable = {
    key: "t",
    kind: "table",
    anchor: { row: 1, column: 1 },
    bindingKey: "rows",
    columns: [{ field: "amount", header: "Amount" }],
    allowEmpty: true,
    filters: [],
    footerLabel: "Total",
    emptyLabel: "No records",
    totals: [
      { operation: "sum", targetField: "amount", unit: { kind: "currency", code: "USD", currencyField: "currency" } },
      { operation: "count", targetField: "name" },
    ],
  };
  const amounts = ["5", "-1.5", "10", "13.5"];
  const read = (node: TableReference, at: SectionRange = range, of = table) => {
    let reads = 0;
    const result = evaluateTableReference(
      node,
      of,
      at,
      (row, column): PlannedCell | undefined =>
        column === 2 ? { row, column, type: "decimal", role: "detail", value: amounts[row - 2] } : undefined,
      (count) => (reads += count)
    );
    return [result.amount.toFixed(), reads];
  };
  const ref = { key: "x", sheetKey: "s", sectionKey: "t", field: "amount" };
  it("aggregates the data rows and counts the cells it read", () => {
    expect(read({ key: "x", sheetKey: "s", sectionKey: "t", op: "count" })).toEqual(["3", 0]);
    expect(read({ ...ref, op: "sum" })).toEqual(["13.5", 3]);
    expect(read({ ...ref, op: "min" })).toEqual(["-1.5", 3]);
    expect(read({ ...ref, op: "max" })).toEqual(["10", 3]);
    expect(read({ ...ref, op: "average", scale: 2 })).toEqual(["4.5", 3]);
    expect(read({ ...ref, op: "total" })).toEqual(["13.5", 0]);
  });
  it("reads one record, requiring the account kind when ids repeat", () => {
    const record = { ...ref, op: "record" as const, companyId: 1, recordId: 7 };
    expect(read({ ...record, accountKind: "bank" })).toEqual(["-1.5", 3]);
    expect(read({ ...record, companyId: 2, recordId: 8 })).toEqual(["10", 3]);
    expect(() => read(record)).toThrow(code("FORMULA_REFERENCE"));
    expect(() => read({ ...record, recordId: 99 })).toThrow(code("FORMULA_REFERENCE"));
    expect(() => read(record, { ...range, recordIdentities: undefined })).toThrow(code("FORMULA_REFERENCE"));
  });
  it("treats the sum of an empty table as zero and refuses its other statistics", () => {
    const empty = { ...range, rowCount: 0, data: null };
    expect(read({ ...ref, op: "sum" }, empty)).toEqual(["0", 0]);
    expect(() => read({ ...ref, op: "min" }, empty)).toThrow(code("FORMULA_VALUE"));
  });
  it("refuses columns that are missing, unsummed or not numeric", () => {
    expect(() => read({ ...ref, op: "total" }, { ...range, footer: null })).toThrow(code("FORMULA_REFERENCE"));
    expect(() => read({ ...ref, field: "gone", op: "sum" })).toThrow(code("FORMULA_REFERENCE"));
    expect(() => read({ ...ref, op: "sum" }, range, { ...table, totals: [] })).toThrow(code("FORMULA_REFERENCE"));
    expect(() => read({ ...ref, field: "name", op: "sum" })).toThrow(code("FORMULA_REFERENCE"));
    const noData = { ...range, columns: [{ ...range.columns[0], data: null }] };
    expect(() => read({ ...ref, op: "sum" }, noData)).toThrow(code("FORMULA_REFERENCE"));
  });
});

const cell = (row: number, column: number, type: PlannedCell["type"], v: PlannedCell["value"]): PlannedCell => ({
  row,
  column,
  type,
  value: v,
  role: "detail",
});
const planned: PlannedWorksheet = {
  key: "s",
  name: "Report",
  sections: [],
  cells: [
    cell(1, 1, "text", "A & B"),
    cell(1, 2, "date", "2026-01-01"),
    cell(2, 1, "boolean", true),
    cell(2, 2, "decimal", "1.5"),
  ],
  merges: [{ top: 3, left: 1, bottom: 3, right: 2 }],
};
const A1 = `<c r="A1" t="inlineStr"><is><t>A &amp; B</t></is></c>`;
const B1 = `<c r="B1" s="1"><v>46023</v></c>`;
const ROW2 = `<row r="2"><c r="A2" t="b"><v>1</v></c><c r="B2"><v>1.5</v></c></row>`;
const MERGES = `<mergeCells><mergeCell ref="A3:B3"/></mergeCells>`;
const sheetXml = (body: string, merges = MERGES) =>
  `<worksheet xmlns="${NS}"><sheetData>${body}</sheetData>${merges}</worksheet>`;
const GOOD = sheetXml(`<row r="1">${A1}${B1}</row>${ROW2}`);

describe("generated sheet parity", () => {
  const verify = (xml: string, sheet = planned) => verifyGeneratedSheet(Buffer.from(xml), sheet, 2);
  it("accepts exactly the planned cells and merges", () => {
    expect(verify(GOOD)).toBe(4);
    expect(verify(GOOD.replace(ROW2, ROW2 + `<row r="4"><c r="A4"/></row>`))).toBe(4);
  });
  it.each<[string, string]>([
    ["a changed amount", GOOD.replace("1.5", "1.6")],
    ["a missing cell", GOOD.replace(B1, "")],
    ["an extra value", GOOD.replace(ROW2, ROW2 + `<row r="4"><c r="A4"><v>1</v></c></row>`)],
    ["a boolean that is not 0 or 1", GOOD.replace("<v>1</v>", "<v>2</v>")],
    ["a number that is not a number", GOOD.replace("1.5", "1,5")],
    ["an oversized number", GOOD.replace("1.5", "1".repeat(101))],
    ["a formula", GOOD.replace("<v>1.5</v>", "<f>1+0.5</f><v>1.5</v>")],
    ["a hidden row", GOOD.replace('r="2">', 'r="2" hidden="1">')],
    ["rows out of order", sheetXml(ROW2 + `<row r="1">${A1}${B1}</row>`)],
    ["a cell in the wrong row", GOOD.replace('r="A2"', 'r="A1"')],
    ["a repeated cell", GOOD.replace(B1, B1 + B1)],
    ["an unknown cell type", GOOD.replace('t="b"', 't="s"')],
    ["an unknown style", GOOD.replace('s="1"', 's="2"')],
    ["text in a number cell", GOOD.replace("<v>1.5</v>", "<t>1.5</t>")],
    ["a value in a text cell", GOOD.replace("<is><t>A &amp; B</t></is>", "<v>1</v>")],
    ["a nested value", GOOD.replace("<v>1.5</v>", "<v><v>1.5</v></v>")],
    ["a missing merge", sheetXml(`<row r="1">${A1}${B1}</row>${ROW2}`, "")],
    ["an unplanned merge", GOOD.replace("A3:B3", "A3:C3")],
    ["a merge without a range", GOOD.replace(' ref="A3:B3"', "")],
    ["a merge outside the merge list", sheetXml(`<row r="1">${A1}${B1}</row>${ROW2}`, `<mergeCell ref="A3:B3"/>`)],
    ["another root element", GOOD.replaceAll("worksheet", "chartsheet")],
    ["a foreign element", GOOD.replace("<sheetData>", `<x xmlns="urn:x"/><sheetData>`)],
    ["cut-off XML", GOOD.slice(0, -5)],
    ["a DTD", "<!DOCTYPE x>" + GOOD],
  ])("refuses %s", (_name, xml) => {
    expect(() => verify(xml)).toThrow("Generated workbook parity failed");
  });
  it("refuses a missing part, a cell without an address and a plan that writes one cell twice", () => {
    expect(() => verify(GOOD.replace('r="A2" ', ""))).toThrow(code("INVALID_XLSX"));
    expect(() => verifyGeneratedSheet(undefined, planned, 2)).toThrow("parity failed");
    expect(() => verify(GOOD, { ...planned, cells: [...planned.cells, planned.cells[0]] })).toThrow("parity failed");
  });
});

const MAIN = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml";
const rel = (id: string, type: string, target: string) =>
  `<Relationship Id="${id}" Type="${REL}/${type}" Target="${target}"/>`;
const rels = (body: string) => `<Relationships xmlns="${PKG}">${body}</Relationships>`;
const book = (body: string) => `<workbook xmlns="${NS}" xmlns:r="${REL}">${body}</workbook>`;
const SHEETS = `<sheets><sheet name="Report" sheetId="1" r:id="r1"/></sheets>`;
const BOOK_RELS = rel("r1", "worksheet", "worksheets/sheet1.xml") + rel("r2", "styles", "styles.xml");
const PARTS: Record<string, string> = {
  "[Content_Types].xml": `<Types xmlns="${CONTENT}"><Override PartName="/xl/workbook.xml" ContentType="${MAIN}"/></Types>`,
  "_rels/.rels": rels(rel("r1", "officeDocument", "xl/workbook.xml")),
  "xl/workbook.xml": book(SHEETS),
  "xl/_rels/workbook.xml.rels": rels(BOOK_RELS),
  "xl/styles.xml": `<styleSheet xmlns="${NS}"><cellXfs><xf/><xf/></cellXfs></styleSheet>`,
  "xl/worksheets/sheet1.xml": GOOD,
};
async function workbook(change: Record<string, string> = {}): Promise<Buffer> {
  const zip = new JSZip();
  for (const [name, text] of Object.entries({ ...PARTS, ...change })) zip.file(name, text, { createFolders: false });
  return zip.generateAsync({ type: "nodebuffer" });
}

describe("generated workbook parity", () => {
  const plan: WorksheetPlan = {
    version: 1,
    origin: "blank",
    snapshotSha256: null,
    sheets: [planned],
    occupiedCells: 4,
  };
  const theme = { "xl/theme/theme1.xml": `<theme xmlns="${DRAW}"/>` };
  const themeRel = { "xl/_rels/workbook.xml.rels": rels(BOOK_RELS + rel("r3", "theme", "theme/theme1.xml")) };
  it("accepts the planned workbook with and without a theme", async () => {
    expect(verifyGeneratedWorkbook(await workbook(), plan)).toBe(4);
    expect(verifyGeneratedWorkbook(await workbook({ ...theme, ...themeRel }), plan)).toBe(4);
  });
  it.each<[string, Record<string, string>]>([
    ["defined names", { "xl/workbook.xml": book(SHEETS + "<definedNames/>") }],
    ["1904 dates", { "xl/workbook.xml": book(`<workbookPr date1904="1"/>` + SHEETS) }],
    ["a missing sheet", { "xl/workbook.xml": book("<sheets/>") }],
    ["no sheet list", { "xl/workbook.xml": book("") }],
    ["a renamed sheet", { "xl/workbook.xml": book(SHEETS.replace("Report", "Other")) }],
    ["a hidden sheet", { "xl/workbook.xml": book(SHEETS.replace("sheetId", 'state="hidden" sheetId')) }],
    ["a theme nobody links to", theme],
    [
      "a wrongly linked theme",
      { ...theme, "xl/_rels/workbook.xml.rels": rels(BOOK_RELS + rel("r3", "x", "styles.xml")) },
    ],
    ["an extra link", { "xl/_rels/workbook.xml.rels": rels(BOOK_RELS + rel("r3", "x", "styles.xml")) }],
    [
      "a second root document",
      { "_rels/.rels": rels(rel("a", "officeDocument", "xl/workbook.xml") + rel("b", "x", "xl/styles.xml")) },
    ],
    ["an extra part", { "xl/calcChain.xml": "<x/>" }],
    [
      "too many styles",
      { "xl/styles.xml": `<styleSheet xmlns="${NS}"><cellXfs>${"<xf/>".repeat(4097)}</cellXfs></styleSheet>` },
    ],
  ])("refuses %s", async (_name, change) => {
    const bytes = await workbook(change);
    expect(() => verifyGeneratedWorkbook(bytes, plan)).toThrow("Generated workbook parity failed");
  });
});

describe("report preview", () => {
  const command = { runId: "7f1f2a54-6d0a-4c62-9d11-0d5f7d6f3a11", sheetIndex: 0, row: 1, column: 1 };
  const preview = async (xml: string, change: Record<string, string> = {}, extra: Partial<typeof command> = {}) => {
    const bytes = await workbook({ "xl/worksheets/sheet1.xml": xml, ...change });
    return () => readGeneratedPreview(bytes, { ...command, ...extra });
  };
  it("reads text, numbers, booleans and empty cells inside the window", async () => {
    const long = "x".repeat(501);
    const body = `<row r="1">${A1}<c r="B1" t="b"><v>0</v></c><c r="C1"/><c r="D1" t="inlineStr"><is><t>${long}_x005F_</t></is></c>
      <x xmlns="urn:x"><v>9</v></x></row>${ROW2}<row r="40"><c r="Z40"><v>7</v></c></row>`;
    const page = (await preview(sheetXml(body)))();
    expect(page.cells.map((c) => [c.row, c.column, c.value, c.truncated])).toEqual([
      [1, 1, "A & B", false],
      [1, 2, false, false],
      [1, 3, null, false],
      [1, 4, "x".repeat(500), true],
      [2, 1, true, false],
      [2, 2, 1.5, false],
    ]);
    expect(page).toMatchObject({ sheetNames: ["Report"], lastRow: 40, lastColumn: 26 });
    expect((await preview(sheetXml(body), {}, { row: 30, column: 20 }))().cells).toEqual([
      { row: 40, column: 26, styleId: 0, value: 7, truncated: false },
    ]);
  });
  const one = (attrs: string, body = "<v>1</v>") => sheetXml(`<row r="1"><c ${attrs}>${body}</c></row>`);
  it.each<[string, string]>([
    ["a formula", one('r="A1"', "<f>1</f>")],
    ["a bad boolean", one('r="A1" t="b"', "<v>yes</v>")],
    ["a bad number", one('r="A1"', "<v>1e999</v>")],
    ["an unknown type", one('r="A1" t="s"')],
    ["a bad style", one('r="A1" s="-1"')],
    ["a style above the limit", one('r="A1" s="5000"')],
    ["a cell inside a cell", one('r="A1"', '<c r="B1"/>')],
    ["another root", `<chartsheet xmlns="${NS}"/>`],
    ["a DTD", "<!DOCTYPE x>" + GOOD],
  ])("refuses %s", async (_name, xml) => {
    expect(await preview(xml)).toThrow(code("NOT_READY"));
  });
  it("refuses unknown, hidden and unnamed sheets", async () => {
    expect(await preview(GOOD, {}, { sheetIndex: 1 })).toThrow(code("NOT_READY"));
    for (const sheets of [SHEETS.replace("sheetId", 'state="hidden" sheetId'), SHEETS.replace('name="Report"', ""), ""])
      expect(await preview(GOOD, { "xl/workbook.xml": book(sheets) })).toThrow(code("NOT_READY"));
    const two = SHEETS.replace("</sheets>", `<sheet name="Second" r:id="r9"/></sheets>`);
    expect(await preview(GOOD, { "xl/workbook.xml": book(two) }, { sheetIndex: 1 })).toThrow(code("NOT_READY"));
    expect(await preview(GOOD, { "xl/workbook.xml": `<book xmlns="${NS}"/>` })).toThrow(code("NOT_READY"));
  });
});
