import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { toArrayBuffer } from "../server/lib/bufferCompatibility";
import { excelNumberFormat, type ExcelNumberFormatKind } from "../shared/universal-excel/numberFormats";
import { defined } from "@shared/defined";

describe("shared Excel number formats: Phase 1", () => {
  it("uses field-specific precision and never produces a naked decimal separator", () => {
    const expected: Array<[ExcelNumberFormatKind, string]> = [
      ["count", "#,##0;-#,##0;0"],
      ["decimal", "#,##0.0##;-#,##0.0##;0.0##"],
      ["weight", "#,##0.0##;-#,##0.0##;0.0##"],
      ["exchange-rate", "0.0000####;-0.0000####;0.0000####"],
      ["percentage", "0.00%;-0.00%;0.00%"],
    ];
    for (const [kind, mask] of expected) {
      expect(excelNumberFormat(kind)).toBe(mask);
      for (const section of mask.split(";")) {
        expect(section).not.toMatch(/\.(?!0)/);
      }
    }
  });

  it("labels money with its real currency, not an assumed USD value", () => {
    expect(excelNumberFormat("money", { currencyCode: "usd" })).toBe('"$"#,##0.00;-"$"#,##0.00;"$"0.00');
    expect(excelNumberFormat("money", { currencyCode: "EUR" })).toContain('"€"#,##0.00');
    expect(excelNumberFormat("money", { currencyCode: "GBP" })).toContain('"£"#,##0.00');
    expect(excelNumberFormat("money", { currencyCode: "CFA" })).toContain('"CFA "#,##0');
    expect(excelNumberFormat("money", { currencyCode: "XAF" })).toContain('"CFA "#,##0');
    expect(excelNumberFormat("money", { currencyCode: "ZMW" })).toContain('"K"#,##0.00');
    expect(excelNumberFormat("money", { currencyCode: "XYZ" })).toContain('"XYZ "#,##0.00');
    expect(() => excelNumberFormat("money")).toThrow(/currency code/);
  });

  it("supports high-precision unit prices, rates, and negative accounting layouts", () => {
    expect(excelNumberFormat("unit-price", { currencyCode: "USD" })).toBe('"$"#,##0.00##;-"$"#,##0.00##;"$"0.00##');
    expect(
      excelNumberFormat("money", {
        currencyCode: "USD",
        minimumFractionDigits: 4,
        maximumFractionDigits: 6,
        negativeStyle: "parentheses",
      })
    ).toBe('"$"#,##0.0000##;("$"#,##0.0000##);"$"0.0000##');
    expect(
      excelNumberFormat("exchange-rate", {
        minimumFractionDigits: 6,
        maximumFractionDigits: 8,
      })
    ).toBe("0.000000##;-0.000000##;0.000000##");
  });

  it("rejects formatting injection and ambiguous precision settings", () => {
    for (const currencyCode of ['USD";[Red]', "USD;EUR", "=USD", "", "  "]) {
      expect(() => excelNumberFormat("money", { currencyCode })).toThrow(/currency code/);
    }
    expect(() =>
      excelNumberFormat("decimal", {
        minimumFractionDigits: 0,
        maximumFractionDigits: 3,
      })
    ).toThrow(/precision/);
    expect(() => excelNumberFormat("count", { minimumFractionDigits: 1 })).toThrow(/precision/);
    expect(() => excelNumberFormat("weight", { maximumFractionDigits: 11 })).toThrow(/precision/);
    expect(() => excelNumberFormat("decimal", { currencyCode: "USD" })).toThrow(/only valid/);
    expect(() => excelNumberFormat("decimal", { negativeStyle: "bad" as "minus" })).toThrow(/negative/);
  });

  it("survives XLSX save/reload with numeric cell values and text-only article codes", async () => {
    const workbook = new ExcelJS.Workbook();
    const ws = workbook.addWorksheet("Formats");
    const row = ws.addRow(["001278", 650, 600, 125.1234, 1.12345678, 0.125, -125.25]);
    const masks = [
      "@",
      excelNumberFormat("count"),
      excelNumberFormat("weight"),
      excelNumberFormat("unit-price", { currencyCode: "USD" }),
      excelNumberFormat("exchange-rate"),
      excelNumberFormat("percentage"),
      excelNumberFormat("money", { currencyCode: "USD" }),
    ];
    masks.forEach((mask, index) => {
      row.getCell(index + 1).numFmt = mask;
    });
    const saved = Buffer.from(await workbook.xlsx.writeBuffer());
    const reloaded = new ExcelJS.Workbook();
    await reloaded.xlsx.load(toArrayBuffer(saved));
    const cells = defined(reloaded.getWorksheet("Formats"), '"Formats" worksheet').getRow(1);
    expect(cells.getCell(1).value).toBe("001278");
    expect(cells.getCell(1).type).toBe(ExcelJS.ValueType.String);
    expect([650, 600, 125.1234, 1.12345678, 0.125, -125.25]).toEqual(
      Array.from({ length: 6 }, (_, i) => cells.getCell(i + 2).value)
    );
    for (let index = 1; index < masks.length; index += 1) {
      expect(cells.getCell(index + 1).type).toBe(ExcelJS.ValueType.Number);
      expect(cells.getCell(index + 1).numFmt).toBe(masks[index]);
    }
  });
});
