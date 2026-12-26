// A finalized-sale return file that cannot be used is refused with the reason.
import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import {
  extractFinalizedReturnReferences,
  readFinalizedReturnImport,
} from "@/pages/factory/others/finalizedSaleReturnImportFile";

function sheetOf(...rows: string[][]) {
  const sheet = new ExcelJS.Workbook().addWorksheet("Returns");
  for (const cells of rows) sheet.addRow(cells);
  return sheet;
}

describe("finalized return import file", () => {
  it("names the row whose reference is too long", () => {
    expect(() => extractFinalizedReturnReferences(sheetOf(["Ref Code"], ["HMD001"], ["H".repeat(101)]))).toThrow(
      "Reference on row 3 exceeds 100 characters"
    );
  });

  it("refuses a sheet without references", () => {
    expect(() => extractFinalizedReturnReferences(sheetOf())).toThrow("The spreadsheet has no references");
    expect(() => extractFinalizedReturnReferences(sheetOf(["Ref Code"]))).toThrow(
      "The spreadsheet has no reference codes"
    );
  });

  it("refuses another kind of file and an empty one", async () => {
    await expect(readFinalizedReturnImport(new File(["HMD001"], "returns.pdf"))).rejects.toThrow(
      "Select a .xlsx or .csv file"
    );
    await expect(readFinalizedReturnImport(new File([], "returns.csv"))).rejects.toThrow("Spreadsheet is empty");
  });
});
