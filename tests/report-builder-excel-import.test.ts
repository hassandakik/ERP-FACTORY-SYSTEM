import ExcelJS from "exceljs";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { prepareWorkbookImport } from "../server/services/reportBuilder/import-template-draft/excelImport";
import { readBoundedWorkbookZip } from "../server/services/reportBuilder/automation-grant/importZip";
import { parseXml } from "../server/services/reportBuilder/automation-grant/importXml";
import { REPORT_IMPORT_LIMITS } from "../server/services/reportBuilder/importLimits";
import { toArrayBuffer } from "../server/lib/bufferCompatibility";
import { defined } from "@shared/defined";

async function fixture() {
  const wb = new ExcelJS.Workbook();
  const sheet = wb.addWorksheet("Summary");
  sheet.getCell("A1").value = "SYNTHETIC_SECRET_LABEL";
  sheet.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFF0000" } };
  sheet.getCell("B2").value = 123456789;
  sheet.getCell("B3").value = { formula: "B2+1", result: 123456790 };
  sheet.getCell("C3").value = { formula: 'HYPERLINK("https://example.invalid/","x")', result: "x" };
  sheet.getColumn(1).width = 24;
  sheet.getRow(1).height = 31;
  sheet.mergeCells("A1:C1");
  sheet.views = [{ state: "frozen", xSplit: 1, ySplit: 1 }];
  sheet.addConditionalFormatting({
    ref: "B2:B3",
    rules: [{ type: "expression", priority: 1, formulae: ["B2>0"], style: { font: { bold: true } } }],
  });
  const hidden = wb.addWorksheet("Private Hidden");
  hidden.state = "veryHidden";
  hidden.getCell("A1").value = "SYNTHETIC_HIDDEN_SECRET";
  return Buffer.from(await wb.xlsx.writeBuffer());
}

async function rewrite(input: Buffer, change: (zip: JSZip) => Promise<void> | void) {
  const zip = await JSZip.loadAsync(input);
  await change(zip);
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

describe("report Excel import", () => {
  it("builds a fresh pending template with visible worksheets only", async () => {
    const result = await prepareWorkbookImport(await fixture());
    expect(result.definition).toMatchObject({ origin: "imported", importReview: "pending", bindings: [] });
    expect(result.definition.worksheets.map((s) => s.name)).toEqual(["Summary"]);
    expect(result.inspection.excludedSheets).toBe(1);
    expect(result.sha256).toMatch(/^[a-f0-9]{64}$/);
  });
  it("keeps original styles, dimensions, merges and freeze panes without values", async () => {
    const result = await prepareWorkbookImport(await fixture());
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(toArrayBuffer(result.layoutBytes));
    const sheet = defined(wb.getWorksheet("Summary"), '"Summary" worksheet');
    expect(sheet.getCell("A1").fill).toMatchObject({ fgColor: { argb: "FFFF0000" } });
    expect(sheet.getCell("A1").value).toBeNull();
    expect(sheet.getCell("B2").value).toBeNull();
    expect(sheet.getCell("B3").value).toBeNull();
    expect(sheet.getRow(1).height).toBe(31);
    expect(sheet.getColumn(1).width).toBe(24);
    expect(sheet.getCell("C1").isMerged).toBe(true);
    expect(sheet.views[0]).toMatchObject({ state: "frozen", xSplit: 1, ySplit: 1 });
  });
  it("detects formula and conditional formatting metadata without executing it", async () => {
    const result = await prepareWorkbookImport(await fixture());
    const sheet = result.inspection.worksheets[0];
    expect(sheet.cells.find((c) => c.address === "B3")).toMatchObject({ kind: "formula", formula: "B2+1" });
    expect(sheet.cells.find((c) => c.address === "C3")?.requiresSecurityReview).toBe(true);
    expect(sheet.conditionalFormats[0].rules[0].formulas).toEqual(["B2>0"]);
    const parts = readBoundedWorkbookZip(result.layoutBytes);
    const xml = [...parts.values()].map((b) => b.toString("utf8")).join("\n");
    expect(xml).not.toContain("SYNTHETIC_SECRET_LABEL");
    expect(xml).not.toContain("SYNTHETIC_HIDDEN_SECRET");
    expect(xml).not.toContain("123456789");
    expect(xml).not.toContain("https://example.invalid/");
    expect(xml).not.toContain("B2+1");
    expect(parts.has("xl/sharedStrings.xml")).toBe(false);
    expect(parts.has("xl/worksheets/sheet2.xml")).toBe(false);
  });
  it("preserves compact full-column formatting ranges", async () => {
    const input = await rewrite(await fixture(), async (zip) => {
      const name = "xl/worksheets/sheet1.xml";
      const xml = await defined(zip.file(name), "zip.file(name)").async("string");
      zip.file(name, xml.replace(/<col min="1" max="1"/, '<col min="1" max="16384"'));
    });
    const result = await prepareWorkbookImport(input);
    expect(result.inspection.worksheets).toHaveLength(1);
  });
  it("rejects non-XLSX input and over-limit compressed uploads", async () => {
    await expect(prepareWorkbookImport(Buffer.from("not an xlsx"))).rejects.toMatchObject({ code: "INVALID_XLSX" });
    await expect(prepareWorkbookImport(Buffer.alloc(REPORT_IMPORT_LIMITS.uploadBytes + 1))).rejects.toMatchObject({
      code: "IMPORT_LIMIT",
    });
  });
  it("rejects macro and embedded-object parts", async () => {
    const input = await fixture();
    for (const name of ["xl/vbaProject.bin", "xl/embeddings/oleObject1.bin", "xl/externalLinks/externalLink1.xml"]) {
      const modified = await rewrite(input, (zip) => {
        zip.file(name, "fake");
      });
      await expect(prepareWorkbookImport(modified)).rejects.toMatchObject({ code: "UNSAFE_XLSX" });
    }
  });
  it("rejects DTDs and malformed XML", () => {
    expect(() => parseXml(Buffer.from('<!DOCTYPE x [<!ENTITY e "bad">]><x>&e;</x>'))).toThrow();
    expect(() => parseXml(Buffer.from("<x><y></x>"))).toThrow();
  });
  it("rejects oversized decompression and inconsistent ZIP size fields", async () => {
    const zip = new JSZip();
    zip.file("[Content_Types].xml", "fake");
    zip.file("xl/workbook.xml", Buffer.alloc(REPORT_IMPORT_LIMITS.entryBytes + 1));
    const bytes = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
    expect(() => readBoundedWorkbookZip(bytes)).toThrow(expect.objectContaining({ code: "IMPORT_LIMIT" }));
    const corrupt = Buffer.from(await fixture());
    corrupt.writeUInt32LE(0, 14);
    expect(() => readBoundedWorkbookZip(corrupt)).toThrow();
  });
  it("rejects external non-hyperlink relationships", async () => {
    const input = await rewrite(await fixture(), async (zip) => {
      const name = "xl/_rels/workbook.xml.rels";
      const xml = await defined(zip.file(name), "zip.file(name)").async("string");
      zip.file(
        name,
        xml.replace(
          "</Relationships>",
          '<Relationship Id="bad" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/externalLink" Target="https://example.invalid/" TargetMode="External"/></Relationships>'
        )
      );
    });
    await expect(prepareWorkbookImport(input)).rejects.toMatchObject({ code: "UNSAFE_XLSX" });
  });
  it("rejects a workbook with no visible worksheets", async () => {
    const input = await rewrite(await fixture(), async (zip) => {
      const name = "xl/workbook.xml";
      const xml = await defined(zip.file(name), "zip.file(name)").async("string");
      zip.file(name, xml.replace('name="Summary"', 'name="Summary" state="hidden"'));
    });
    await expect(prepareWorkbookImport(input)).rejects.toBeDefined();
  });
});
