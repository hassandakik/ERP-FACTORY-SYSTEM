import JSZip from "jszip";
import PDFDocument from "pdfkit";
import { describe, expect, it } from "vitest";
import { defined } from "@shared/defined";
import { templateDefinitionSchema } from "../shared/reportBuilder/templateDefinition";
import { drawInvoicePdfHeader } from "../server/helpers/drawInvoicePdfHeader";
import type { InvoiceData } from "../server/helpers/generateInvoicePdfWrapText";
import { renderFormattedWorkbook } from "../server/services/reportBuilder/automation-grant/formattedWorkbook";
import { baselineCell, readBaselineCells } from "../server/services/reportBuilder/baseline-comparison/baselineWorkbook";
import { planReportWorksheets } from "../server/services/reportBuilder/report-generation/worksheetPlanner";

/** Draw only the header into an uncompressed PDF and read back its text. */
async function header(over: Partial<InvoiceData>, mali = false, zmw = false) {
  const doc = new PDFDocument({ margin: 0, size: "A4", compress: false });
  const chunks: Buffer[] = [];
  doc.on("data", (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise((resolve) => doc.on("end", resolve));
  const data: InvoiceData = {
    voucherDate: "2026-01-10",
    description: null,
    exchangeRate: null,
    currency: "USD",
    isCreditSale: false,
    companyName: "Shop One",
    userName: "Ali",
    customerName: null,
    items: [],
    hideProfitCols: false,
    compactMode: false,
    ...over,
  };
  const { y } = drawInvoicePdfHeader({ doc, HEADER_BAR_H: 50, MARGIN_X: 36, USABLE_W: 500 }, data, mali, zmw);
  doc.end();
  await done;
  const text = [
    ...Buffer.concat(chunks)
      .toString("latin1")
      .matchAll(/\[(.*?)\] TJ/g),
  ]
    .map(([, line]) =>
      [...line.matchAll(/<([0-9a-f]+)>/g)].map(([, hex]) => Buffer.from(hex, "hex").toString("latin1")).join("")
    )
    .join("\n");
  return { y, text };
}

describe("the top of a POS invoice", () => {
  it("shows the sale's own rate and the credit customer, and moves the table down for them", async () => {
    const plain = await header({ exchangeRate: 600 });
    expect(plain.text.split("\n")).toEqual(["POS INVOICE", "Shop One", "Date: 2026-01-10", "User: Ali"]);
    expect(plain.y).toBe(56);
    const cfa = await header({ exchangeRate: 1600.6 }, true);
    expect(cfa.text).toContain("Sale Rate: $1 = 1,601 CFA");
    expect(cfa.y).toBe(79);
    const credit = await header({ exchangeRate: 27.123456, isCreditSale: true, customerName: "Moussa" }, false, true);
    expect(credit.text).toContain("Sale Rate: $1 = 27.123456 ZMW");
    expect(credit.text).toContain("CREDIT SALE\nCustomer: Moussa");
    expect(credit.y).toBe(112);
  });

  it("uses less room in compact mode and skips what is unknown", async () => {
    const compact = await header(
      { compactMode: true, exchangeRate: 600, isCreditSale: true, customerName: "Moussa" },
      true
    );
    expect(compact.y).toBe(94);
    const unknown = await header({ compactMode: true, isCreditSale: true }, true);
    expect(unknown.y).toBe(54);
    expect(unknown.text).not.toMatch(/Rate|CREDIT/);
  });
});

const sheetPath = "xl/worksheets/sheet1.xml";
async function workbook(sheetData: string, edits: Record<string, (xml: string) => string> = {}) {
  const definition = templateDefinitionSchema.parse({
    version: 1,
    origin: "blank",
    importReview: "not-required",
    bindings: [],
    worksheets: [
      {
        key: "sheet",
        name: "Summary",
        sections: [{ key: "t", kind: "label", text: "T", anchor: { row: 1, column: 1 } }],
      },
    ],
  });
  const zip = await JSZip.loadAsync((await renderFormattedWorkbook(planReportWorksheets(definition, null))).bytes);
  const all: typeof edits = {
    [sheetPath]: (xml) => xml.replace(/<cols>.*<\/cols>/s, "").replace(/<sheetData>.*<\/sheetData>/s, sheetData),
    ...edits,
  };
  for (const [path, edit] of Object.entries(all)) {
    const before = await defined(zip.file(path), path).async("string");
    const after = edit(before);
    expect(after).not.toBe(before);
    zip.file(path, after);
  }
  return zip.generateAsync({ type: "nodebuffer" });
}

describe("reading the original workbook's cells", () => {
  const at = (address: string, sheet = "Summary") => ({ sheet, address });
  const data = (rows: string) => `<sheetData>${rows}</sheetData>`;

  it("accepts plain numbers and names every other state", async () => {
    const cells: [string, string, object][] = [
      ["A1", `<c r="A1"><v>12.50</v></c>`, { state: "numeric", value: "12.5", formula: false }],
      ["B1", `<c r="B1" t="n"><f>1+1</f><v>1E3</v></c>`, { state: "numeric", value: "1000", formula: true }],
      ["C1", `<c r="C1"><v></v></c>`, { state: "missing" }],
      ["D1", `<c r="D1"/>`, { state: "missing" }],
      ["E1", `<c r="E1"><f>1+1</f><v></v></c>`, { state: "missing-formula-cache", formula: true }],
      ["F1", `<c r="F1" t="b"><v>1</v></c>`, { state: "non-numeric" }],
      ["G1", `<c r="G1"><v>1E31</v></c>`, { state: "non-numeric" }],
      ["H1", `<c r="H1"><v>1E-31</v></c>`, { state: "non-numeric" }],
      ["I1", `<c r="I1"><v>${"1".repeat(81)}</v></c>`, { state: "non-numeric" }],
      ["J1", `<c r="J1" t="e"><v>#N/A</v></c>`, { state: "error" }],
      ["K1", "", { state: "missing" }],
      ["A3", "", { state: "missing" }],
      ["A2", "", { state: "hidden" }],
    ];
    const rows = `<row r="1">${cells.map(([, xml]) => xml).join("")}</row><row r="2" hidden="1"><c r="A2"><v>1</v></c></row>`;
    const found = readBaselineCells(
      await workbook(data(rows)),
      cells.map(([address]) => at(address))
    );
    for (const [address, , expected] of cells)
      expect(baselineCell(found, at(address)), address).toMatchObject(expected);
    expect(baselineCell(found, at("Z9"))).toEqual({ state: "missing", value: null, formula: false });
  });

  it("hides cells of hidden columns and reports sheets that are absent", async () => {
    const columns = `<cols><col min="2" max="3" hidden="true"/></cols>`;
    const bytes = await workbook(
      columns + data(`<row r="1"><c r="A1"><v>1</v></c><c r="B1"><v>2</v></c><c r="D1"><v>4</v></c></row>`)
    );
    const found = readBaselineCells(bytes, [at("A1"), at("B1"), at("D1"), at("A1", "Other")]);
    expect([at("A1"), at("B1"), at("D1"), at("A1", "Other")].map((cell) => baselineCell(found, cell).state)).toEqual([
      "numeric",
      "hidden",
      "numeric",
      "missing",
    ]);
  });

  it("refuses damaged rows, repeated cells, the 1904 calendar and too many cells", async () => {
    const one = [at("A1")];
    const cell = `<c r="A1"><v>1</v></c>`;
    for (const rows of [`<row r="1"/><row r="1"/>`, `<row r="0"/>`, `<row r="1.5"/>`, `<row r="50001"/>`])
      await expect(workbook(data(rows)).then((bytes) => readBaselineCells(bytes, one))).rejects.toThrow(
        "Invalid baseline row"
      );
    const twice = await workbook(data(`<row r="1">${cell}${cell}</row>`));
    expect(() => readBaselineCells(twice, one)).toThrow("Duplicate baseline cell");
    const mac = await workbook(data(""), {
      "xl/workbook.xml": (xml) => xml.replace("<sheets>", `<workbookPr date1904="1"/><sheets>`),
    });
    expect(() => readBaselineCells(mac, one)).toThrow("Unsupported baseline date system");
    expect(() => readBaselineCells(mac, [])).toThrow("Comparison range limit");
    expect(() =>
      readBaselineCells(
        mac,
        Array.from({ length: 101 }, () => at("A1"))
      )
    ).toThrow("Comparison range limit");
  });
});
