import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { toArrayBuffer } from "../server/lib/bufferCompatibility";
import { buildUniversalExcelWorkbook, type UniversalExcelWorkbookSpec } from "../shared/universal-excel/engine";
import { defined } from "@shared/defined";

function spec(mode: UniversalExcelWorkbookSpec["mode"] = "report"): UniversalExcelWorkbookSpec {
  return {
    schemaVersion: 1,
    title: "Formatting",
    mode,
    currencyCode: "USD",
    sheets: [
      {
        kind: "grouped",
        name: "Typed",
        columns: [
          { key: "code", header: "Code", type: "text" },
          { key: "count", header: "Count", type: "integer" },
          { key: "kg", header: "Weight", type: "decimal", numberFormat: "weight" },
          { key: "price", header: "Price", type: "money", numberFormat: "unit-price" },
          { key: "native", header: "Native", type: "money", currencyKey: "currency" },
          { key: "rate", header: "FX", type: "decimal", numberFormat: "exchange-rate" },
          { key: "fixed", header: "Explicit", type: "money", numFmt: "0.0000" },
        ],
        groups: [
          {
            label: "Group",
            rows: [
              {
                code: "001278",
                count: 650,
                kg: 600,
                price: 0.1234,
                native: 25.5,
                currency: "EUR",
                rate: 1.123456,
                fixed: 1.25,
              },
              {
                code: "001279",
                count: 0,
                kg: 0.125,
                price: -1.25,
                native: 0,
                currency: "USD",
                rate: 1,
                fixed: 0,
              },
            ],
            footer: { code: "Subtotal", count: 650, native: 25.5, currency: "EUR" },
          },
        ],
        footer: { code: "Total", count: 650, price: 1.23, native: 25.5, currency: "EUR" },
      },
    ],
  };
}

describe("report currency and semantic numeric formats", () => {
  it("persists semantic formats and unmodified numbers in detail and both total rows", async () => {
    const { workbook } = buildUniversalExcelWorkbook(spec());
    const restored = new ExcelJS.Workbook();
    await restored.xlsx.load(toArrayBuffer(Buffer.from(await workbook.xlsx.writeBuffer())));
    const ws = defined(restored.getWorksheet("Typed"), '"Typed" worksheet');
    expect(ws.getCell("A7").value).toBe("001278");
    expect(ws.getCell("B7").numFmt).toBe("#,##0;-#,##0;0");
    expect(ws.getCell("C7").numFmt).toContain("0.0##");
    expect(ws.getCell("C7").value).toBe(600);
    expect(ws.getCell("D7").numFmt).toContain('"$"#,##0.00##');
    expect(ws.getCell("D7").value).toBe(0.1234);
    expect(ws.getCell("E7").numFmt).toContain('"€"');
    expect(ws.getCell("E8").numFmt).toContain('"$"');
    expect(ws.getCell("E8").value).toBe(0);
    expect(ws.getCell("E9").numFmt).toBe(ws.getCell("E7").numFmt);
    expect(ws.getCell("E10").numFmt).toBe(ws.getCell("E7").numFmt);
    expect(ws.getCell("E10").value).toBe(25.5);
    expect(ws.getCell("F7").numFmt).toContain("0.0000####");
    expect(ws.getCell("G7").numFmt).toBe("0.0000");
  });

  it("requires actual currencies for populated mixed-currency cells and never invents a USD label", () => {
    const invalid = spec();
    const sheet = invalid.sheets[0];
    if (sheet.kind !== "grouped") throw new Error("Expected grouped sheet");
    const missing = { ...sheet, footer: { code: "Total", native: 25 } };
    expect(() => buildUniversalExcelWorkbook({ ...invalid, sheets: [missing] })).toThrow(/Missing Excel row currency/);
    const legacy = buildUniversalExcelWorkbook({
      ...invalid,
      currencyCode: undefined,
      sheets: [
        {
          kind: "table",
          name: "Legacy",
          columns: [{ key: "amount", header: "Amount", type: "money" }],
          rows: [{ amount: 25 }],
        },
      ],
    });
    expect(defined(legacy.workbook.getWorksheet("Legacy"), '"Legacy" worksheet').getCell("A6").numFmt).toBe("#,##0.00");
  });

  it("rejects semantic formats on incompatible cell types", () => {
    expect(() =>
      buildUniversalExcelWorkbook({
        ...spec(),
        sheets: [
          {
            kind: "table",
            name: "Bad",
            columns: [{ key: "amount", header: "Amount", type: "text", numberFormat: "money" }],
            rows: [{ amount: "125" }],
          },
        ],
      })
    ).toThrow(/does not match the cell type/);
  });

  it("does not alter import template numeric masks or header coordinates", () => {
    const { workbook } = buildUniversalExcelWorkbook(spec("import-template"));
    const ws = defined(workbook.getWorksheet("Typed"), '"Typed" worksheet');
    expect(ws.getCell("A1").value).toBe("Code");
    expect(ws.getCell("A3").value).toBe("001278");
    expect(ws.getCell("C3").numFmt).toBe("#,##0.###");
    expect(ws.getCell("D3").numFmt).toBe("#,##0.00");
    expect(ws.getCell("E3").numFmt).toBe("#,##0.00");
  });
});
