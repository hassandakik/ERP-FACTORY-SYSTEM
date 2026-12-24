import JSZip from "jszip";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  inspectPackage,
  relationships,
  tableRanges,
} from "../server/services/reportBuilder/automation-grant/importPackage";
import { inspectSheet, cellPosition } from "../server/services/reportBuilder/automation-grant/importSheet";
import { readBoundedWorkbookZip } from "../server/services/reportBuilder/automation-grant/importZip";
import { CONTENT, DRAW, NS, PKG, REL, parseXml } from "../server/services/reportBuilder/automation-grant/importXml";
import { readStyleSource, sourceStyleId } from "../server/services/reportBuilder/automation-grant/importedStyleSource";
import { defined } from "@shared/defined";

const code = (value: string) => expect.objectContaining({ code: value });
const MAIN = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml";
const rels = (body: string) => `<Relationships xmlns="${PKG}">${body}</Relationships>`;
const rel = (id: string, type: string, target: string) =>
  `<Relationship Id="${id}" Type="${REL}/${type}" Target="${target}"/>`;

const PARTS: Record<string, string> = {
  "[Content_Types].xml": `<Types xmlns="${CONTENT}"><Override PartName="/xl/workbook.xml" ContentType="${MAIN}"/></Types>`,
  "_rels/.rels": rels(rel("r1", "officeDocument", "xl/workbook.xml")),
  "xl/workbook.xml": `<workbook xmlns="${NS}" xmlns:r="${REL}"><sheets><sheet name="Layout" sheetId="1" r:id="r1"/></sheets></workbook>`,
  "xl/_rels/workbook.xml.rels": rels(
    rel("r1", "worksheet", "worksheets/sheet1.xml") + rel("r2", "styles", "/xl/styles.xml")
  ),
  "xl/styles.xml": `<styleSheet xmlns="${NS}"><cellXfs><xf/><xf/><xf/></cellXfs><unknown/></styleSheet>`,
  "xl/worksheets/sheet1.xml": `<worksheet xmlns="${NS}"><sheetData/></worksheet>`,
};
function entries(change: Record<string, string | null> = {}): Map<string, Buffer> {
  const merged = Object.entries({ ...PARTS, ...change });
  return new Map(merged.flatMap(([name, xml]) => (xml === null ? [] : [[name, Buffer.from(xml)] as const])));
}
async function zipOf(change: Record<string, string | null> = {}, compression: "STORE" | "DEFLATE" = "STORE") {
  const zip = new JSZip();
  for (const [name, data] of entries(change)) zip.file(name, data, { createFolders: false });
  return zip.generateAsync({ type: "nodebuffer", compression });
}
const sheet = (body: string, styles = 3) =>
  inspectSheet(
    parseXml(Buffer.from(`<worksheet xmlns="${NS}" xmlns:r="${REL}">${body}</worksheet>`)),
    { key: "s", name: "S", originalIndex: 0 },
    styles
  );
const rows = (body: string) => sheet(`<sheetData>${body}</sheetData>`);

describe("workbook package parts", () => {
  it("reads the style count, keeps only known style parts and resolves absolute targets", () => {
    const result = inspectPackage(entries());
    expect(result.styleCount).toBe(3);
    expect(result.styleXml).not.toContain("unknown");
    expect(result.rels.get("r2")?.target).toBe("xl/styles.xml");
    expect(result.themeXml).toBeUndefined();
  });
  it("assumes one default style when the workbook has no style part", () => {
    const only = rels(rel("r1", "worksheet", "worksheets/sheet1.xml"));
    expect(inspectPackage(entries({ "xl/_rels/workbook.xml.rels": only }))).toMatchObject({
      styleCount: 1,
      styleXml: undefined,
    });
    expect(inspectPackage(entries({ "xl/_rels/workbook.xml.rels": null })).rels.size).toBe(0);
  });
  const book = "xl/_rels/workbook.xml.rels";
  it.each<[string, Record<string, string | null>, string]>([
    ["missing content types", { "[Content_Types].xml": null }, "INVALID_XLSX"],
    ["foreign content types", { "[Content_Types].xml": `<Types xmlns="urn:x"/>` }, "INVALID_XLSX"],
    ["no main workbook type", { "[Content_Types].xml": `<Types xmlns="${CONTENT}"/>` }, "INVALID_XLSX"],
    [
      "macro content type",
      { "[Content_Types].xml": `<Types xmlns="${CONTENT}"><Default/><Default ContentType="a.macroEnabled"/></Types>` },
      "UNSAFE_XLSX",
    ],
    ["no office document", { "_rels/.rels": rels("") }, "INVALID_XLSX"],
    ["foreign relationships root", { "_rels/.rels": `<Relationships xmlns="urn:x"/>` }, "INVALID_XLSX"],
    ["wrong workbook root", { "xl/workbook.xml": `<book xmlns="${NS}"/>` }, "INVALID_XLSX"],
    ["wrong styles root", { "xl/styles.xml": `<styles xmlns="${NS}"/>` }, "INVALID_XLSX"],
    ["no cell formats", { "xl/styles.xml": `<styleSheet xmlns="${NS}"/>` }, "INVALID_XLSX"],
    ["relationship without id", { [book]: rels(`<Relationship Type="t" Target="x"/>`) }, "INVALID_XLSX"],
    [
      "duplicate relationship id",
      { [book]: rels(rel("r1", "a", "styles.xml") + rel("r1", "a", "styles.xml")) },
      "INVALID_XLSX",
    ],
    ["target outside the package", { [book]: rels(rel("r1", "styles", "../../secret.xml")) }, "INVALID_XLSX"],
    ["target that does not exist", { [book]: rels(rel("r1", "styles", "none.xml")) }, "INVALID_XLSX"],
    ["network target", { [book]: rels(rel("r1", "styles", "//host/styles.xml")) }, "UNSAFE_XLSX"],
    ["escaped target", { [book]: rels(rel("r1", "styles", "%2e/styles.xml")) }, "UNSAFE_XLSX"],
    [
      "wrong theme root",
      { "xl/theme/theme1.xml": `<theme xmlns="${NS}"/>`, [book]: rels(rel("t", "theme", "theme/theme1.xml")) },
      "INVALID_XLSX",
    ],
  ])("refuses %s", (_name, change, expected) => {
    expect(() => inspectPackage(entries(change))).toThrow(code(expected));
  });
  it("keeps a valid theme and drops links to other files from it", () => {
    const theme = `<theme xmlns="${DRAW}"><blip/><clrScheme name="A&amp;B"/></theme>`;
    const result = inspectPackage(
      entries({
        "xl/theme/theme1.xml": theme,
        "xl/_rels/workbook.xml.rels": rels(rel("t", "theme", "theme/theme1.xml")),
      })
    );
    expect(result.themeXml).toContain('<clrScheme name="A&amp;B"/>');
    expect(result.themeXml).not.toContain("blip");
  });
  it("marks a hyperlink as external and reads table ranges by relationship", () => {
    const part = "xl/worksheets/sheet1.xml";
    const relPart = "xl/worksheets/_rels/sheet1.xml.rels";
    const link = `<Relationship Id="h" Type="${REL}/hyperlink" Target="https://example.invalid" TargetMode="External"/>`;
    const make = (table: string) =>
      entries({ [relPart]: rels(link + rel("t", "table", "../tables/table1.xml")), "xl/tables/table1.xml": table });
    const good = make(`<table xmlns="${NS}" ref="A1:C9"/>`);
    expect(relationships(good, part).get("h")).toEqual({ type: `${REL}/hyperlink`, target: "", external: true });
    expect(tableRanges(good, part, [])).toEqual([]);
    expect(tableRanges(good, part, ["t"])).toEqual(["A1:C9"]);
    for (const id of ["missing", "h"]) expect(() => tableRanges(good, part, [id])).toThrow(code("INVALID_XLSX"));
    for (const bad of [`<table xmlns="urn:x" ref="A1"/>`, `<list xmlns="${NS}" ref="A1"/>`, `<table xmlns="${NS}"/>`])
      expect(() => tableRanges(make(bad), part, ["t"])).toThrow(code("INVALID_XLSX"));
  });
  it("refuses bytes that are not UTF-8 and XML nested too deeply", () => {
    expect(() => parseXml(Buffer.from([0x3c, 0xff, 0x3e]))).toThrow(code("INVALID_XLSX"));
    expect(() => parseXml(Buffer.from("<a>".repeat(65) + "</a>".repeat(65)))).toThrow(code("IMPORT_LIMIT"));
  });
});

describe("worksheet inspection", () => {
  it("classifies cells and flags the hidden ones", () => {
    const { sheet: result, xml } = sheet(
      `<dimension ref="A1:C2"/><cols><col min="2" max="2" hidden="1" style="1"/></cols><sheetData>
        <row r="1" s="2"><c r="A1" t="e"><v>#REF!</v></c><c r="B1" s="2"><v>5</v></c><c r="C1"/></row>
        <row r="2" hidden="true"><c r="A2" t="e"><f t="shared" si="4" ref="A2:A3">B1/0</f></c></row>
        <row r="4"><c r="A4"><is><t>x</t></is></c></row></sheetData>
        <conditionalFormatting><cfRule/></conditionalFormatting>
        <mergeCells><mergeCell ref="A5"/></mergeCells><autoFilter ref="A1:C1"/>
        <tableParts><tablePart r:id="t1"/><tablePart/></tableParts>
        <sheetViews><sheetView showGridLines="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/>`
    );
    expect(result.cells.map((c) => [c.address, c.kind, c.styleId, !!c.hiddenRow, !!c.hiddenColumn])).toEqual([
      ["A1", "error", 0, false, false],
      ["B1", "literal", 2, false, true],
      ["C1", "blank", 0, false, false],
      ["A2", "formula", 0, true, false],
      ["A4", "literal", 0, false, false],
    ]);
    expect(result.cells[3]).toMatchObject({
      formulaType: "shared",
      sharedIndex: "4",
      formulaRange: "A2:A3",
      cachedError: true,
      hasCachedValue: false,
      requiresSecurityReview: false,
    });
    expect(result.rowBands).toEqual([
      { firstRow: 1, lastRow: 2 },
      { firstRow: 4, lastRow: 4 },
    ]);
    expect(result).toMatchObject({
      usedRange: "A1:C2",
      autoFilter: "A1:C1",
      tableRefs: ["t1", ""],
      merges: ["A5"],
      omittedFeatures: ["conditionalFormatting", "tableParts"],
      conditionalFormats: [{ range: "", rules: [{ type: "unknown", formulas: [] }] }],
    });
    expect(xml).toContain('<sheetView showGridLines="0" workbookViewId="0"/>');
    expect(xml).toContain('<sheetFormatPr defaultRowHeight="15"/>');
    expect(xml).not.toContain("#REF!");
  });
  it("returns an empty inventory for an empty sheet", () => {
    expect(sheet("").sheet).toMatchObject({ usedRange: null, autoFilter: null, cells: [], rowBands: [], merges: [] });
  });
  it("converts addresses to positions", () => {
    expect(cellPosition("AB12")).toEqual([12, 28]);
    expect(() => cellPosition("a1")).toThrow(code("INVALID_XLSX"));
    expect(() => cellPosition("A50001")).toThrow(code("IMPORT_LIMIT"));
    expect(() => cellPosition("ZZZ1")).toThrow(code("IMPORT_LIMIT"));
  });
  const long = "1".repeat(8193);
  it.each([
    ["a cell without an address", `<row r="1"><c/></row>`, "INVALID_XLSX"],
    ["a cell in another row", `<row r="1"><c r="A2"/></row>`, "INVALID_XLSX"],
    ["cells out of order", `<row r="1"><c r="B1"/><c r="A1"/></row>`, "INVALID_XLSX"],
    ["rows out of order", `<row r="2"/><row r="1"/>`, "INVALID_XLSX"],
    ["a row without a number", `<row/>`, "INVALID_XLSX"],
    ["a fractional style", `<row r="1"><c r="A1" s="1.5"/></row>`, "INVALID_XLSX"],
    ["an unknown cell style", `<row r="1"><c r="A1" s="3"/></row>`, "IMPORT_LIMIT"],
    ["an unknown row style", `<row r="1" s="9"/>`, "IMPORT_LIMIT"],
    ["a row beyond the limit", `<row r="50001"/>`, "IMPORT_LIMIT"],
    ["a formula beyond the limit", `<row r="1"><c r="A1"><f>${long}</f></c></row>`, "IMPORT_LIMIT"],
  ])("refuses %s", (_name, body, expected) => {
    expect(() => rows(body)).toThrow(code(expected));
  });
  it.each([
    ["a merge without a range", `<mergeCells><mergeCell/></mergeCells>`, "INVALID_XLSX"],
    ["a three-part merge", `<mergeCells><mergeCell ref="A1:B1:C1"/></mergeCells>`, "INVALID_XLSX"],
    ["a reversed merge", `<mergeCells><mergeCell ref="B2:A1"/></mergeCells>`, "INVALID_XLSX"],
    ["a merge with reversed columns", `<mergeCells><mergeCell ref="B1:A1"/></mergeCells>`, "INVALID_XLSX"],
    ["merges covering too much", `<mergeCells><mergeCell ref="A1:C50000"/></mergeCells>`, "IMPORT_LIMIT"],
    ["a column starting at zero", `<cols><col min="0" max="1"/></cols>`, "INVALID_XLSX"],
    ["a reversed column range", `<cols><col min="3" max="1"/></cols>`, "INVALID_XLSX"],
    ["an unknown column style", `<cols><col min="1" max="1" style="7"/></cols>`, "IMPORT_LIMIT"],
    [
      "an oversized conditional formula",
      `<conditionalFormatting><cfRule><formula>${long}</formula></cfRule></conditionalFormatting>`,
      "IMPORT_LIMIT",
    ],
  ])("refuses %s", (_name, body, expected) => {
    expect(() => sheet(body)).toThrow(code(expected));
  });
  it("refuses a part that is not a worksheet", () => {
    const identity = { key: "s", name: "S", originalIndex: 0 };
    for (const xml of [`<chart xmlns="${NS}"/>`, `<worksheet xmlns="urn:x"/>`])
      expect(() => inspectSheet(parseXml(Buffer.from(xml)), identity, 1)).toThrow(code("INVALID_XLSX"));
  });
});

describe("zip structure", () => {
  const readable = (bytes: Buffer) => [...readBoundedWorkbookZip(bytes).keys()].sort();
  /** Offsets of the end record and of the first central and local entry. */
  const offsets = (b: Buffer) => ({ end: b.length - 22, central: b.readUInt32LE(b.length - 6) });
  async function damaged(change: (b: Buffer, at: { end: number; central: number }) => void) {
    const bytes = await zipOf();
    change(bytes, offsets(bytes));
    return () => readBoundedWorkbookZip(bytes);
  }
  it("reads stored and deflated entries alike", async () => {
    expect(readable(await zipOf())).toEqual(Object.keys(PARTS).sort());
    expect(readable(await zipOf({}, "DEFLATE"))).toEqual(Object.keys(PARTS).sort());
  });
  it.each<[string, string, (b: Buffer, at: { end: number; central: number }) => void]>([
    ["a multi-disk archive", "INVALID_XLSX", (b, at) => b.writeUInt16LE(1, at.end + 4)],
    ["a second-disk directory", "INVALID_XLSX", (b, at) => b.writeUInt16LE(1, at.end + 6)],
    ["a wrong entry count", "INVALID_XLSX", (b, at) => b.writeUInt16LE(1, at.end + 8)],
    ["a wrong directory size", "INVALID_XLSX", (b, at) => b.writeUInt32LE(1, at.end + 12)],
    ["a broken central signature", "INVALID_XLSX", (b, at) => b.writeUInt32LE(0, at.central)],
    ["an encrypted entry", "UNSAFE_XLSX", (b, at) => b.writeUInt16LE(1, at.central + 8)],
    ["an unknown compression method", "UNSAFE_XLSX", (b, at) => b.writeUInt16LE(12, at.central + 10)],
    ["an entry on another disk", "UNSAFE_XLSX", (b, at) => b.writeUInt16LE(1, at.central + 34)],
    ["an entry name past the directory", "UNSAFE_XLSX", (b, at) => b.writeUInt16LE(60000, at.central + 28)],
    ["a non-UTF-8 name", "INVALID_XLSX", (b, at) => b.writeUInt8(0xff, at.central + 46)],
    ["an absolute name", "UNSAFE_XLSX", (b, at) => b.write("/", at.central + 46)],
    ["a name with a space", "UNSAFE_XLSX", (b, at) => b.write(" ", at.central + 46)],
    ["a local name that differs", "INVALID_XLSX", (b) => b.write("X", 30)],
    ["a broken local signature", "INVALID_XLSX", (b) => b.writeUInt32LE(0, 0)],
    ["a local method that differs", "INVALID_XLSX", (b) => b.writeUInt16LE(8, 8)],
    ["a local name length that differs", "INVALID_XLSX", (b) => b.writeUInt16LE(1, 26)],
    ["an entry stored inside the directory", "INVALID_XLSX", (b, at) => b.writeUInt32LE(at.central, at.central + 42)],
    ["a changed byte", "INVALID_XLSX", (b) => b.writeUInt8(b.readUInt8(60) ^ 1, 60)],
    ["an entry larger than allowed", "IMPORT_LIMIT", (b, at) => b.writeUInt32LE(17 * 1024 * 1024, at.central + 24)],
  ])("refuses %s", async (_name, expected, change) => {
    expect(await damaged(change)).toThrow(code(expected));
  });
  it("refuses missing required parts, name clashes and path tricks", async () => {
    const read = async (change: Record<string, string | null>) => {
      const bytes = await zipOf(change);
      return () => readBoundedWorkbookZip(bytes);
    };
    expect(await read({ "xl/workbook.xml": null })).toThrow(code("INVALID_XLSX"));
    expect(await read({ "[Content_Types].xml": null })).toThrow(code("INVALID_XLSX"));
    expect(await read({ "XL/Workbook.xml": "x" })).toThrow(code("UNSAFE_XLSX"));
    expect(await read({ ["a".repeat(241)]: "x" })).toThrow(code("UNSAFE_XLSX"));
    expect(await read({ "xl/./a.xml": "x" })).toThrow(code("UNSAFE_XLSX"));
    expect(await read({ "xl//a.xml": "x" })).toThrow(code("UNSAFE_XLSX"));
    expect(() => readBoundedWorkbookZip(Buffer.alloc(30))).toThrow(code("INVALID_XLSX"));
  });
  it("verifies the size descriptor that follows a streamed entry", async () => {
    const zip = new JSZip();
    for (const [name, data] of entries()) zip.file(name, data, { createFolders: false });
    const bytes = await zip.generateAsync({ type: "nodebuffer", streamFiles: true });
    expect(readable(bytes)).toEqual(Object.keys(PARTS).sort());
    const signature = bytes.indexOf(Buffer.from([0x50, 0x4b, 0x07, 0x08]));
    bytes.writeUInt32LE(1, signature + 8);
    expect(() => readBoundedWorkbookZip(bytes)).toThrow(code("INVALID_XLSX"));
  });
});

describe("stored layout source", () => {
  const SHEET = "xl/worksheets/sheet1.xml";
  async function source(body: string, change: Record<string, string | null> = {}) {
    const bytes = await zipOf({ [SHEET]: `<worksheet xmlns="${NS}">${body}</worksheet>`, ...change });
    return () => readStyleSource({ bytes, sha256: createHash("sha256").update(bytes).digest("hex") });
  }
  it("finds a cell's style from the cell, its row, its column, then the permitted default", async () => {
    const read = await source(
      `<cols><col min="4" max="5" style="2"/></cols><sheetData><row r="1" s="1"><c r="A1" s="2"/><c r="B1"/></row></sheetData>
       <mergeCells><mergeCell ref="A3:B4"/></mergeCells>`
    );
    const layout = defined(read().sheets.get("Layout"), "Layout sheet");
    expect(layout.merges).toEqual([{ top: 3, left: 1, bottom: 4, right: 2 }]);
    const style = (row: number, column: number, allow = false) => sourceStyleId(layout, row, column, allow);
    expect([style(1, 1), style(1, 2), style(1, 9), style(7, 5), style(7, 9, true)]).toEqual([2, 0, 1, 2, 0]);
    expect(() => style(7, 9)).toThrow(code("FORMAT_CONFIG"));
  });
  it.each([
    ["a cell that still holds a value", `<sheetData><row r="1"><c r="A1"><v>1</v></c></row></sheetData>`],
    ["a typed cell", `<sheetData><row r="1"><c r="A1" t="s"/></row></sheetData>`],
    ["cell text", `<sheetData><row r="1"><c r="A1">secret</c></row></sheetData>`],
    ["a repeated cell", `<sheetData><row r="1"><c r="A1"/><c r="A1"/></row></sheetData>`],
    ["a cell in another row", `<sheetData><row r="1"><c r="A2"/></row></sheetData>`],
    ["a repeated row", `<sheetData><row r="1"/><row r="1"/></sheetData>`],
    ["row zero", `<sheetData><row r="0"/></sheetData>`],
    ["a row without a number", `<sheetData><row/></sheetData>`],
    ["an unknown style", `<sheetData><row r="1"><c r="A1" s="3"/></row></sheetData>`],
    ["a one-cell merge", `<mergeCells><mergeCell ref="A1"/></mergeCells>`],
    ["a merge without a range", `<mergeCells><mergeCell/></mergeCells>`],
    ["a reversed merge", `<mergeCells><mergeCell ref="B2:A1"/></mergeCells>`],
    ["a merge with reversed columns", `<mergeCells><mergeCell ref="B1:A2"/></mergeCells>`],
  ])("refuses %s", async (_name, body) => {
    expect(await source(body)).toThrow(code("FORMAT_CONFIG"));
  });
  const workbook = (sheets: string) => `<workbook xmlns="${NS}" xmlns:r="${REL}"><sheets>${sheets}</sheets></workbook>`;
  it.each<[string, Record<string, string>]>([
    ["an extra package part", { "docProps/app.xml": "<x/>" }],
    ["a part that is not a worksheet", { [SHEET]: `<chart xmlns="${NS}"/>` }],
    ["a sheet without a name", { "xl/workbook.xml": workbook(`<sheet r:id="r1"/>`) }],
    ["a hidden sheet", { "xl/workbook.xml": workbook(`<sheet name="A" state="hidden" r:id="r1"/>`) }],
    ["a sheet pointing at the styles", { "xl/workbook.xml": workbook(`<sheet name="A" r:id="r2"/>`) }],
    [
      "two sheets of one name",
      { "xl/workbook.xml": workbook(`<sheet name="A" r:id="r1"/><sheet name="A" r:id="r1"/>`) },
    ],
  ])("refuses %s", async (_name, change) => {
    expect(await source("", change)).toThrow(code("FORMAT_CONFIG"));
  });
});
