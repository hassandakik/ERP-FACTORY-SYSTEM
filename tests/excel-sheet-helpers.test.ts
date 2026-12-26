import ExcelJS from "exceljs";
import fs from "fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { companyLogoImage, fitColumns, solidFill } from "../server/lib/excelSheet";

afterEach(() => vi.restoreAllMocks());

describe("shared Excel sheet helpers", () => {
  it("fills with the colour given", () => {
    expect(solidFill("FF1F3864")).toEqual({ type: "pattern", pattern: "solid", fgColor: { argb: "FF1F3864" } });
  });

  it("fits columns to their text, within 16 and 40 characters", () => {
    const sheet = new ExcelJS.Workbook().addWorksheet("Report");
    sheet.addRow(["Id", "x".repeat(20), "x".repeat(90)]);
    fitColumns(sheet);
    expect(sheet.columns.map((column) => column.width)).toEqual([16, 24, 40]);
  });

  it("adds the logo, and leaves it out when it cannot be read", () => {
    const workbook = new ExcelJS.Workbook();
    expect(companyLogoImage(workbook)).toBe(0);
    vi.spyOn(fs, "readFileSync").mockImplementation(() => {
      throw new Error("unreadable");
    });
    expect(companyLogoImage(workbook)).toBeNull();
    vi.spyOn(fs, "existsSync").mockReturnValue(false);
    expect(companyLogoImage(workbook)).toBeNull();
  });
});
