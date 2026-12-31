import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { XL } from "@shared/reportColors";
import { styleUniversalFinancialWorkbook } from "@shared/universal-excel/financialWorkbookStyle";
import { styleSpecializedWorkbook } from "@shared/universal-excel/specializedWorkbookStyle";

const fill = (argb: string) => ({ type: "pattern" as const, pattern: "solid" as const, fgColor: { argb } });
const argbOf = (cell: ExcelJS.Cell) => (cell.fill as ExcelJS.FillPattern).fgColor?.argb;

function report() {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Report");
  const row = sheet.addRow(["Title", "Total", "Late", 12.5]);
  row.getCell(1).fill = fill(XL.brand);
  row.getCell(1).font = { bold: true, size: 14, color: { argb: XL.white } };
  row.getCell(2).fill = fill(XL.brandSoft);
  row.getCell(2).font = { color: { argb: XL.brand } };
  row.getCell(3).fill = fill(XL.dangerSoft);
  row.getCell(3).font = { color: { argb: XL.danger } };
  return { workbook, row };
}

describe("a company's accent colour in Excel reports", () => {
  it("recolours the brand shades and leaves colours with a meaning alone", () => {
    const { workbook, row } = report();
    styleUniversalFinancialWorkbook(workbook, [{ name: "Report" }], { accentColor: "#0F766E" });

    expect(argbOf(row.getCell(1))).toBe("FF0F766E");
    expect(row.getCell(1).font).toMatchObject({ bold: true, size: 14, color: { argb: XL.white } });
    expect(argbOf(row.getCell(2))).toBe("FFE2EFEE");
    expect(row.getCell(2).font.color?.argb).toBe("FF0F766E");
    expect(argbOf(row.getCell(3))).toBe(XL.dangerSoft);
    expect(row.getCell(3).font.color?.argb).toBe(XL.danger);
    expect(row.getCell(4).value).toBe(12.5);
  });

  it("writes dark text on a light accent", () => {
    const { workbook, row } = report();
    styleUniversalFinancialWorkbook(workbook, [{ name: "Report" }], { accentColor: "#FACC15" });
    expect(row.getCell(1).font.color?.argb).not.toBe(XL.white);
  });

  it("changes nothing for the standard colour or in a template people send back", () => {
    const standard = report();
    styleUniversalFinancialWorkbook(standard.workbook, [{ name: "Report" }], undefined);
    expect(argbOf(standard.row.getCell(1))).toBe(XL.brand);

    const template = report();
    styleSpecializedWorkbook(template.workbook, {
      appearance: { accentColor: "#0F766E" },
      sheets: [{ name: "Report", purpose: "import-template" }],
    });
    expect(argbOf(template.row.getCell(1))).toBe(XL.brand);
  });
});
