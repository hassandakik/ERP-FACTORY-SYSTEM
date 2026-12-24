/** Export of a sheet made in the editor: values, formulas, styles and layout survive the trip into a real .xlsx file. */
import type { Sheet } from "@fortune-sheet/core";
import ExcelJS from "exceljs";
import * as XLSX from "xlsx-js-style";
import { describe, expect, it } from "vitest";
import { fortuneToXlsx, indexToColLetter } from "@/pages/spreadsheet-editor/SpreadsheetEditorFortuneToXlsx";
import type { EditorCell } from "@/pages/spreadsheet-editor/spreadsheetEditorModel";

const sheet = (fields: Partial<Sheet>): Sheet => ({ id: "1", name: "Stock", status: 1, order: 0, ...fields });
const cell = (r: number, c: number, v: EditorCell | null) => ({ r, c, v });

async function exported(...sheets: Sheet[]) {
  const bytes: ArrayBuffer = XLSX.write(fortuneToXlsx(sheets, XLSX), { type: "array", bookType: "xlsx" });
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(bytes);
  return workbook.worksheets;
}

describe("fortuneToXlsx", () => {
  it("keeps the type of each value, formulas and number formats", async () => {
    const [stock] = await exported(
      sheet({
        celldata: [
          cell(0, 0, { v: 1234.5, m: "1,234.50", ct: { fa: "#,##0.00", t: "n" } }),
          cell(0, 1, { v: "007", m: "007", ct: { fa: "@", t: "s" } }),
          cell(0, 2, { v: true, m: "TRUE" }),
          cell(1, 0, { f: "A1*2", v: 2469, m: "2469" }),
          cell(1, 1, { m: "shown only" }),
          cell(1, 2, null),
          cell(1, 3, { bg: "#ff0000" }),
        ],
      })
    );
    expect(stock.getCell("A1").value).toBe(1234.5);
    expect(stock.getCell("A1").numFmt).toBe("#,##0.00");
    expect(stock.getCell("B1").value).toBe("007");
    expect(stock.getCell("C1").value).toBe(true);
    expect(stock.getCell("A2").formula).toBe("A1*2");
    expect(stock.getCell("B2").value).toBe("shown only");
    expect(stock.getCell("D2").value).toBeNull();
  });

  it("carries fonts, fills, alignment and borders over", async () => {
    const [stock] = await exported(
      sheet({
        data: [
          [
            {
              v: "a",
              bl: 1,
              it: 1,
              un: 1,
              cl: 1,
              fs: 14,
              fc: "#112233",
              ff: "Arial",
              bg: "#ffee00",
              ht: 0,
              vt: 1,
              tb: "2",
            },
            { v: "b", ht: 2 },
          ],
        ],
      }),
      sheet({
        name: "Borders",
        celldata: [
          cell(0, 0, { v: 1, b: { l: { style: 8, color: "#ff0000" }, t: { style: 99 }, r: {} } } as EditorCell),
          cell(0, 1, { v: 2, b: { l: {} } } as EditorCell),
        ],
      })
    );
    const styled = stock.getCell("A1");
    expect(styled.font).toMatchObject({
      bold: true,
      italic: true,
      underline: true,
      strike: true,
      size: 14,
      name: "Arial",
    });
    expect(styled.font.color?.argb).toContain("112233");
    expect(styled.fill).toMatchObject({ pattern: "solid", fgColor: { argb: expect.stringContaining("FFEE00") } });
    expect(styled.alignment).toMatchObject({ horizontal: "center", vertical: "top", wrapText: true });
    expect(stock.getCell("B1").alignment).toMatchObject({ horizontal: "right" });
  });

  it("maps border styles and falls back to a thin black line", () => {
    const book = fortuneToXlsx(
      [
        sheet({
          celldata: [
            cell(0, 0, { v: 1, b: { l: { style: 8, color: "#ff0000" }, t: { style: 99 }, r: {} } } as EditorCell),
            cell(0, 1, { v: 2, b: { l: {} } } as EditorCell),
          ],
        }),
      ],
      XLSX
    );
    expect(book.Sheets.Stock.A1.s).toEqual({
      border: {
        left: { style: "medium", color: { rgb: "FF0000" } },
        top: { style: "thin", color: { rgb: "000000" } },
      },
    });
    expect(book.Sheets.Stock.B1.s).toBeUndefined();
  });

  it("keeps merged cells, sizes, hidden rows and columns and the filter", async () => {
    const [stock] = await exported(
      sheet({
        celldata: [cell(0, 0, { v: "Title" }), cell(3, 2, { v: 1 })],
        config: {
          merge: { "0_0": { r: 0, c: 0, rs: 1, cs: 3 } },
          columnlen: { "0": 140 },
          colhidden: { "1": 0 },
          rowlen: { "0": 40 },
          rowhidden: { "2": 0 },
        },
        filter_select: { row: [1, 3], column: [0, 2] },
      })
    );
    expect(stock.getCell("C1").isMerged).toBe(true);
    expect(stock.getColumn(1).width).toBeCloseTo(20.8, 0);
    expect(stock.getColumn(2).hidden).toBe(true);
    expect(stock.getColumn(3).hidden).toBe(false);
    expect(stock.getRow(1).height).toBeCloseTo(30, 0);
    expect(stock.getRow(3).hidden).toBe(true);
    expect(stock.autoFilter).toBe("A2:C4");
  });

  it("names columns past Z the way Excel does", () => {
    expect([0, 25, 26, 51, 52, 701, 702].map(indexToColLetter)).toEqual(["A", "Z", "AA", "AZ", "BA", "ZZ", "AAA"]);
  });
});
