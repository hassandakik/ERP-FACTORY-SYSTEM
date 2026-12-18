import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import type { SackProfitMetrics, SackProfitReport } from "@shared/retailSackProfitability";
import { buildRetailSackProfitabilityWorkbook } from "../server/services/retail/retailSackProfitabilityWorkbook";
import { readExcel, writeWorkbook } from "../server/excelHelper";
import { defined } from "@shared/defined";

const original: SackProfitMetrics = {
  originalQuantity: 200,
  soldQuantity: 120,
  remainingQuantity: 80,
  lostQuantity: 0,
  inTransitQuantity: 10,
  originalCost: "200.00",
  salesRevenue: "600.00",
  costOfGoodsSold: "120.00",
  grossProfit: "480.00",
  remainingCost: "80.00",
  lossCost: "0.00",
  sellThroughPct: "60.00",
  grossMarginPct: "80.00",
};
const scope = {
  companyName: "Online Retail",
  filters: [{ label: "Supplier", value: "Factory A" }],
};

function example(): SackProfitReport {
  return {
    currency: "USD",
    asOf: "2026-12-04T05:30:00.000Z",
    summary: original,
    total: 1,
    nextOffset: null,
    itemTotal: 1,
    nextItemOffset: null,
    rows: [
      {
        ...original,
        sackId: 7,
        sackReference: "REF 007",
        sackCode: "00042",
        supplierId: 9,
        supplierName: "Factory A",
        baleType: "Cream",
        articleCode: "0011",
        importDate: "2026-12-01",
        status: "submitted",
      },
    ],
    suppliers: [{ ...original, key: "9", label: "Factory A" }],
    baleTypes: [{ ...original, key: "Cream", label: "Cream" }],
    items: [
      {
        ...original,
        sackId: 7,
        rowNumber: 2,
        name: " =SUM(99,99)",
        category: "Tops",
        sku: "00312",
        barcode: "001234567890123456",
        locationId: 18,
        locationName: "@Warehouse",
        sellingPrice: "5.00",
      },
    ],
  };
}

function byHeader(ws: ExcelJS.Worksheet, row: number, header: string) {
  const names = ws.getRow(5).values;
  if (!Array.isArray(names)) throw Error("Missing column headers");
  const column = names.indexOf(header);
  if (column < 1) throw Error("Missing column " + header);
  return ws.getCell(row, column);
}

describe("Retail sack profitability XLSX", () => {
  it("round-trips the filtered report, group totals and item evidence as editable Excel cells", async () => {
    const bytes = await writeWorkbook(buildRetailSackProfitabilityWorkbook(example(), scope));
    expect(bytes.subarray(0, 4)).toEqual(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
    const { workbook, SheetNames } = await readExcel(bytes);
    expect(SheetNames).toEqual(["Summary", "Sacks", "By supplier", "By bale type", "Items by location"]);
    for (const sheet of workbook.worksheets) {
      expect(sheet.getCell("A2").text).toContain("Online Retail");
      expect(sheet.getCell("A3").text).toContain("Supplier: Factory A");
      expect(sheet.views[0]).toMatchObject({ state: "frozen", ySplit: 5 });
    }
    const sacks = defined(workbook.getWorksheet("Sacks"), '"Sacks" worksheet');
    expect(byHeader(sacks, 6, "Sack code").value).toBe("00042");
    expect(byHeader(sacks, 6, "Import date").value).toEqual(new Date("2026-12-01T00:00:00Z"));
    const items = defined(workbook.getWorksheet("Items by location"), '"Items by location" worksheet');
    expect(byHeader(items, 6, "Sack reference").value).toBe("REF 007");
    expect(byHeader(items, 6, "Barcode").value).toBe("001234567890123456");
    expect(byHeader(items, 6, "Item name").value).toBe("' =SUM(99,99)");
    expect(byHeader(items, 6, "Location").value).toBe("'@Warehouse");
    expect(byHeader(items, 6, "Item name").type).toBe(ExcelJS.ValueType.String);
    expect(byHeader(items, 6, "Item selling price").type).toBe(ExcelJS.ValueType.Number);
    for (const name of ["Sacks", "By supplier", "By bale type", "Items by location"]) {
      const ws = defined(workbook.getWorksheet(name), "ws");
      expect(byHeader(ws, 6, "Original pieces").value).toBe(200);
      expect(byHeader(ws, 6, "Remaining pieces").value).toBe(80);
      expect(byHeader(ws, 6, "Realized gross profit").value).toBe(480);
      expect(byHeader(ws, 6, "Cost of goods sold").value).toBe(120);
      expect(byHeader(ws, 6, "Net sales revenue").value).toBe(600);
      expect(byHeader(ws, 6, "Sell-through").value).toBe(0.6);
      expect(byHeader(ws, 6, "Gross profit margin").value).toBe(0.8);
      expect(byHeader(ws, 6, "Gross profit margin").numFmt).toContain("%");
      if (name !== "Items by location") {
        expect(ws.getCell(7, 1).value).toBe("Total");
        expect(byHeader(ws, 7, "Realized gross profit").value).toBe(480);
      }
    }
  });

  it("uses the server's rounded values and blanks an undefined percentage", async () => {
    const report = example();
    report.summary = {
      ...original,
      grossProfit: "-0.67",
      grossMarginPct: null,
      sellThroughPct: "83.33",
    };
    const { workbook } = await readExcel(await writeWorkbook(buildRetailSackProfitabilityWorkbook(report)));
    const summary = defined(workbook.getWorksheet("Summary"), '"Summary" worksheet');
    const values = new Map<string, ExcelJS.Cell>();
    summary.eachRow((row, i) => {
      values.set(row.getCell(1).text, summary.getCell(i, 2));
    });
    expect(defined(values.get("Realized gross profit"), "values.get(...)").value).toBe(-0.67);
    expect(defined(values.get("Realized gross profit"), "values.get(...)").numFmt).toContain("[Red]");
    expect(defined(values.get("Gross profit margin"), 'values entry "Gross profit margin"').value).toBeNull();
    expect(defined(values.get("Sell-through"), 'values.get("Sell-through")').value).toBeCloseTo(0.8333, 12);
    expect(
      byHeader(defined(workbook.getWorksheet("Sacks"), '"Sacks" worksheet'), 7, "Realized gross profit").value
    ).toBe(-0.67);
  });

  it("includes every item in a selection that spans multiple screen pages", async () => {
    const report = example();
    report.items = Array.from({ length: 227 }, (_, i) => ({
      ...report.items[0],
      rowNumber: i + 2,
      sku: String(i + 1).padStart(4, "0"),
    }));
    report.itemTotal = report.items.length;
    const { workbook } = await readExcel(await writeWorkbook(buildRetailSackProfitabilityWorkbook(report)));
    const ws = defined(workbook.getWorksheet("Items by location"), '"Items by location" worksheet');
    expect(ws.rowCount).toBe(5 + 227);
    expect(byHeader(ws, 5 + 227, "SKU").value).toBe("0227");
  });

  it("prevents an incomplete page or mismatched drilldown from being labeled a full export", () => {
    const complete = example();
    for (const change of [{ nextOffset: 1 }, { nextItemOffset: 1 }, { total: 2 }, { itemTotal: 2 }]) {
      expect(() => buildRetailSackProfitabilityWorkbook({ ...complete, ...change })).toThrow(/complete filtered/);
    }
    expect(() =>
      buildRetailSackProfitabilityWorkbook({
        ...complete,
        items: [{ ...complete.items[0], sackId: 999 }],
      })
    ).toThrow(/source sack/);
  });
});
