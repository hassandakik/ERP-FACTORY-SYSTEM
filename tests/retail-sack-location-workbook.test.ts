import { describe, expect, it } from "vitest";
import type ExcelJS from "exceljs";
import { allocateRetailSackCost } from "../server/services/retail/retail-sack-custody/retailSackCostAllocation.mjs";
import {
  projectSackLocationInventory,
  type SackLocationSource,
} from "../server/services/retail/retail-sack-custody/retailSackLocationProjection.mjs";
import { buildRetailSackLocationWorkbook } from "../server/services/retail/retailSackLocationWorkbook";
import { readExcel, writeWorkbook } from "../server/excelHelper";
import { defined } from "@shared/defined";

const source: SackLocationSource = {
  sackId: 83,
  sackReference: "TRUCK-83",
  sackCode: "00083",
  supplierId: 9,
  receivedDate: "2026-03-29",
  version: 5,
  locationId: 2,
  allocation: allocateRetailSackCost("1.000000", [{ rowNumber: 2, quantity: 3 }]),
  contents: [
    {
      rowNumber: 2,
      quantity: 3,
      name: "=WINTER",
      category: "Clothing",
      brand: "North",
      size: "M",
      color: "Red",
      sku: "000012",
    },
  ],
  batches: [
    {
      sackId: 83,
      rowNumber: 2,
      variantId: 57,
      barcode: "0041100",
      status: "available",
      offset: 0,
      quantity: 1,
      locationId: 11,
    },
    {
      sackId: 83,
      rowNumber: 2,
      variantId: 57,
      barcode: "0041100",
      status: "sold",
      offset: 1,
      quantity: 1,
      locationId: 11,
    },
    {
      sackId: 83,
      rowNumber: 2,
      variantId: 57,
      barcode: "0041100",
      status: "in_transit",
      offset: 2,
      quantity: 1,
      locationId: 14,
    },
  ],
};
const asOf = "2026-12-04T05:30:00Z";
const scope = {
  companyName: "Online Retail",
  filters: [{ label: "Sack reference", value: source.sackReference }],
  locations: new Map([
    [2, "Intake"],
    [11, "Store A"],
    [14, "Store B"],
  ]),
  suppliers: new Map([[9, "Factory A"]]),
};
function getCell(sheet: ExcelJS.Worksheet, row: number, header: string) {
  const columns = sheet.getRow(5).values;
  if (!Array.isArray(columns) || columns.indexOf(header) < 1) throw Error("Missing " + header);
  return sheet.getCell(row, columns.indexOf(header));
}

describe("Location inventory by sack XLSX", () => {
  it("exports the source receipt, original descriptions and separate exact on-hand, sold and transit costs", async () => {
    const result = projectSackLocationInventory([source], {
      status: "all",
      sackReference: "TRUCK-83",
    });
    const { workbook } = await readExcel(
      await writeWorkbook(buildRetailSackLocationWorkbook({ ...result, asOf }, scope))
    );
    expect(workbook.worksheets.map((s) => s.name)).toEqual(["Summary", "Location inventory"]);
    const summary = defined(workbook.getWorksheet("Summary"), '"Summary" worksheet');
    expect(summary.getCell("A2").text).toContain("Online Retail");
    expect(summary.getCell("A3").text).toContain("Sack reference: TRUCK-83");
    const data = new Map<string, [ExcelJS.CellValue, ExcelJS.CellValue]>();
    summary.eachRow((r, i) => {
      if (i > 5) data.set(r.getCell(1).text, [r.getCell(2).value, r.getCell(3).value]);
    });
    expect(data.get("Sold")).toEqual([1, 0.333333]);
    expect(data.get("In transit")).toEqual([1, 0.333333]);
    expect(data.get("Remaining on hand")).toEqual([1, 0.333334]);
    const sheet = defined(workbook.getWorksheet("Location inventory"), '"Location inventory" worksheet');
    expect(sheet.views[0]).toMatchObject({ state: "frozen", ySplit: 5 });
    expect(sheet.rowCount).toBe(9);
    const rows = [6, 7, 8];
    const r = defined(
      rows.find((n) => getCell(sheet, n, "Stock status").value === "Available"),
      "r"
    );
    expect(getCell(sheet, r, "Original receiving location").value).toBe("Intake");
    expect(getCell(sheet, r, "Current or last location").value).toBe("Store A");
    expect(getCell(sheet, r, "Supplier").value).toBe("Factory A");
    expect(getCell(sheet, r, "Receipt date").value).toEqual(new Date("2026-03-29T00:00:00Z"));
    expect(getCell(sheet, r, "Barcode").value).toBe("0041100");
    expect(getCell(sheet, r, "Item name").value).toBe("'=WINTER");
    expect(getCell(sheet, r, "Color").value).toBe("Red");
    expect(getCell(sheet, r, "Original item quantity").value).toBe(3);
    expect(getCell(sheet, r, "Average unit cost").value).toBe(0.333334);
    expect(getCell(sheet, r, "Remaining inventory cost").numFmt).toContain("0.00####");
    expect(getCell(sheet, 9, "Pieces on hand").value).toBe(1);
    expect(getCell(sheet, 9, "Remaining inventory cost").value).toBe(0.333334);
  });

  it("honors a specific current location and refuses a page-sized export of a larger result", async () => {
    const filtered = projectSackLocationInventory([source], {
      status: "all",
      locationId: 14,
      brand: "North",
    });
    const book = buildRetailSackLocationWorkbook({ ...filtered, asOf }, scope);
    const { workbook } = await readExcel(await writeWorkbook(book));
    const ws = defined(workbook.getWorksheet("Location inventory"), '"Location inventory" worksheet');
    expect(ws.rowCount).toBe(7);
    expect(getCell(ws, 6, "Stock status").value).toBe("In transit");
    expect(getCell(ws, 6, "Remaining inventory cost").value).toBe(0);
    expect(getCell(ws, 6, "Current or last location").value).toBe("Store B");
    const page = projectSackLocationInventory([source], {
      status: "all",
      limit: 1,
    });
    expect(() => buildRetailSackLocationWorkbook({ ...page, asOf })).toThrow(/complete filtered/);
  });
});
