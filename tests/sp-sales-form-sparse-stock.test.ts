import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { defined } from "@shared/defined";
import { buildAgeingSheet } from "../server/services/sp-sales-form-v2/buildAgeingSheet";
import { buildSummaryItemwiseSheet } from "../server/services/sp-sales-form-v2/buildSummaryItemwiseSheet";
import { buildSummarySheet } from "../server/services/sp-sales-form-v2/buildSummarySheet";
import { buildItemRegistry } from "../server/services/sp-sales-form-v2/itemRegistry";
import { applyCell, pn, setCellNum, setCellVal } from "../server/services/sp-sales-form-v2/styleHelpers";
import type { InvEntry, ItemRow } from "../server/services/sp-sales-form-v2/types";

const empty = (stockItemId: number, change: Partial<ItemRow> = {}): ItemRow => ({
  stockItemId,
  itemCode: `C${stockItemId}`,
  itemName: `Item ${stockItemId}`,
  groupName: "Shoes",
  itemUom: "BAG",
  openQty: 0,
  openRate: 0,
  openValue: 0,
  salesByDate: new Map(),
  closeQty: 0,
  closeRate: 0,
  closeValue: 0,
  totalQty: 0,
  totalSales: 0,
  totalCost: 0,
  avgMonthlyQty: 0,
  ...change,
});
const values = (ws: ExcelJS.Worksheet, row: number, columns: number) =>
  Array.from({ length: columns }, (_, i) => ws.getCell(row, i + 1).value);
const sheet = (wb: ExcelJS.Workbook, name: string) => defined(wb.getWorksheet(name), name);
const rowOf = (ws: ExcelJS.Worksheet, text: string) => {
  const found = Array.from({ length: ws.rowCount }, (_, i) => i + 1).find((r) => ws.getCell(r, 1).value === text);
  return defined(found, text);
};

describe("supplier partner sales form with sparse stock", () => {
  it("puts each item in the bucket of its last stock-in", () => {
    const wb = new ExcelJS.Workbook();
    const items = [1, 2, 3, 4, 5, 6, 7].map((id) => empty(id, { closeQty: id, closeValue: id * 2 }));
    const valueOnly = empty(8, { closeValue: 5 });
    const ages = new Map([
      [1, "2026-06-30"],
      [2, "2026-05-31"],
      [3, "2026-05-01"],
      [4, "2026-04-01"],
      [5, "2026-03-02"],
      [6, "2026-01-01"],
    ]);
    buildAgeingSheet(wb, [...items, valueOnly, empty(9)], ages, "2026-06-30");
    const ws = sheet(wb, "Ageing");
    expect([2, 3, 4, 5, 6, 7, 8, 9].map((r) => values(ws, r, 10).slice(5))).toEqual([
      [1, null, null, null, null],
      [2, null, null, null, null],
      [null, 3, null, null, null],
      [null, null, 4, null, null],
      [null, null, null, 5, null],
      [null, null, null, null, 6],
      [null, null, null, null, 7],
      [null, null, null, null, null],
    ]);
    expect(ws.getCell(2, 11).value).toBe("Last stock-in 2026-06-30 (0d)");
    expect(ws.getCell(8, 11).value).toBe("No movement record — defaulted to 121+");
    expect(values(ws, 10, 10)).toEqual(["TOTAL", "TOTAL", "TOTAL", 28, 61, 3, 3, 4, 5, 13]);
  });
  it("leaves totals blank when nothing is in stock", () => {
    const wb = new ExcelJS.Workbook();
    buildAgeingSheet(wb, [empty(1)], new Map(), "2026-06-30");
    expect(values(sheet(wb, "Ageing"), 2, 10).slice(3)).toEqual([null, null, null, null, null, null, null]);
  });
  it("leaves blank cells for an item without movement", () => {
    const wb = new ExcelJS.Workbook();
    const sold = empty(2, {
      openQty: 9,
      openRate: 2,
      totalQty: 4,
      totalSales: 40,
      totalCost: 10,
      closeQty: 5,
      closeValue: 10,
      avgMonthlyQty: 3,
    });
    buildSummaryItemwiseSheet(wb, [empty(1), sold], 30);
    const ws = sheet(wb, "Summary-Itemwise");
    expect(values(ws, 2, 12)).toEqual(["Shoes", "C1", "Item 1", ...Array.from({ length: 9 }, () => null)]);
    expect(values(ws, 3, 12)).toEqual(["Shoes", "C2", "Item 2", 9, 2, 4, 10, 40, 30, 5, 10, 3]);
  });
  it("shows days and groups without sales, and names missing headings", () => {
    const wb = new ExcelJS.Workbook();
    const sold = empty(1, {
      openQty: 9,
      openValue: 18,
      totalQty: 4,
      totalSales: 40,
      totalCost: 10,
      closeQty: 5,
      closeValue: 10,
      salesByDate: new Map([["2026-06-02", { qty: 4, totalSales: 40, totalCost: 10 }]]),
    });
    const range = { companyId: 1, fromDate: "2026-06-01", toDate: "2026-06-02" };
    buildSummarySheet(wb, [sold, empty(2, { groupName: "" })], ["2026-06-01", "2026-06-02"], range);
    const ws = sheet(wb, "Summary");
    expect([ws.getCell(2, 2).value, ws.getCell(3, 2).value]).toEqual(["", "All Locations"]);
    expect(values(ws, rowOf(ws, "2026-06-01"), 6)).toEqual(["2026-06-01", null, null, null, null, null]);
    expect(values(ws, rowOf(ws, "2026-06-02"), 6)).toEqual(["2026-06-02", 4, 40, 10, 30, 10]);
    expect(values(ws, rowOf(ws, "Shoes"), 7)).toEqual(["Shoes", 9, 4, 40, 30, 5, 10]);
    expect(values(ws, rowOf(ws, "(Ungrouped)"), 7)).toEqual(["(Ungrouped)", null, null, null, null, null, null]);
  });
  it("completes an item from whichever source knows its name and rate", () => {
    const inv = (stockItemId: number, change: Partial<InvEntry> = {}): [number, InvEntry] => [
      stockItemId,
      {
        stockItemId,
        stockItemCode: "",
        stockItemName: "",
        stockGroupName: "",
        stockItemUom: "BAG",
        quantity: 1,
        averageRate: 0,
        totalValue: 1,
        ...change,
      },
    ];
    const named = {
      stockItemCode: "B-1",
      stockItemName: "Boots",
      stockGroupName: "Shoes",
      averageRate: 6,
      quantity: 2,
    };
    const sale = { stockItemId: 1, itemCode: "x", itemName: "x", groupName: "x", uom: "BAG", saleDate: "2026-06-01" };
    const amounts = { qty: 1, totalSales: 10, totalCost: 6, totalDeduction: 0.5 };
    const rows = buildItemRegistry(
      new Map([inv(1), inv(3)]),
      new Map([inv(1, named), inv(2, { quantity: 0, totalValue: 0 })]),
      [
        { ...sale, ...amounts },
        { ...sale, ...amounts },
        { ...sale, ...amounts, stockItemId: 4, itemName: "Belt", groupName: "Shoes" },
      ],
      0
    );
    const byId = (id: number) =>
      defined(
        rows.find((r) => r.stockItemId === id),
        "row"
      );
    expect(rows).toHaveLength(3);
    expect(byId(1)).toMatchObject({ itemCode: "B-1", itemName: "Boots", groupName: "Shoes", openRate: 6 });
    expect(byId(4)).toMatchObject({ itemCode: "x", itemName: "Belt", groupName: "Shoes", openRate: 0 });
    expect(byId(1)).toMatchObject({ totalQty: 2, totalSales: 20, totalCost: 12, avgMonthlyQty: 0 });
    expect(byId(1).salesByDate.get("2026-06-01")).toMatchObject({ qty: 2, totalDeduction: 1 });
  });
  it("writes plain cells when no style is asked for", () => {
    const ws = new ExcelJS.Workbook().addWorksheet("x");
    const red: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFF0000" } };
    applyCell(ws, 1, 1, "a");
    setCellVal(ws, 1, 2, "b");
    setCellNum(ws, 1, 3, 4);
    setCellNum(ws, 1, 4, 5, red);
    setCellVal(ws, 1, 5, "c", { bold: true }, red, { horizontal: "center" });
    expect(values(ws, 1, 5)).toEqual(["a", "b", 4, 5, "c"]);
    expect(ws.getCell(1, 1).fill).toBeUndefined();
    expect(ws.getCell(1, 3).fill).toBeUndefined();
    expect([ws.getCell(1, 4).fill, ws.getCell(1, 5).fill]).toEqual([red, red]);
    expect(ws.getCell(1, 5)).toMatchObject({ font: { bold: true }, alignment: { horizontal: "center" } });
    expect([pn(null), pn("abc"), pn("1.5")]).toEqual([0, 0, 1.5]);
  });
});
