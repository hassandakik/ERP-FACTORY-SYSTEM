import { excelNumberFormat } from "@shared/universal-excel/numberFormats";
// Extracted from ./registerLocationInventoryExcelExportRoute.ts
import ExcelJS from "exceljs";
import type Decimal from "decimal.js";
import { MoneyDecimal, toMoney } from "../../../lib/money";
import { amount, cents, plus } from "./locationInventoryRoutesAmount";
import type { loadLocationInventoryExcelData } from "./loadLocationInventoryExcelData";

type GroupedRow = {
  articleCode: string;
  productName: string;
  category: string;
  baleCount: number;
  lostCount: number;
  totalWeight: number;
  productionPrice: number;
  sellingPrice: number;
};

const NUM_FMT = excelNumberFormat("weight");
const moneyFmt = excelNumberFormat("money", { currencyCode: "USD" });
const rateFmt = excelNumberFormat("unit-price", { currencyCode: "USD" });
const INT_FMT = "#,##0";

export async function buildLocationInventoryExcelWorkbook(
  {
    bales,
    productCategoryNameMap,
    includeCost,
    includeSellPrice,
  }: Pick<
    Extract<Awaited<ReturnType<typeof loadLocationInventoryExcelData>>, { done: false }>,
    "bales" | "productCategoryNameMap" | "includeCost" | "includeSellPrice"
  >,
  isWiperOrGarbage: (catName: string) => boolean,
  productProductionPriceMap: Map<number, number>,
  productSellingPriceMap: Map<number, number>,
  bookView = false
) {
  const mainGrouped = new Map<number, GroupedRow>();
  const wgGrouped = new Map<number, GroupedRow>();
  for (const b of bales) {
    const pid = b.productId || 0;
    const weight = amount(b.weightKg).toNumber();
    const catName = productCategoryNameMap.get(pid) || b.category || "";
    const target = isWiperOrGarbage(catName) ? wgGrouped : mainGrouped;
    const existing = target.get(pid);
    if (existing) {
      existing.totalWeight = plus(existing.totalWeight, weight);
      existing.baleCount += 1;
      existing.lostCount += b.status === "LOST" ? 1 : 0;
    } else {
      const buildSetInput = () => ({
        articleCode: b.articleCode || b.baleCode || "",
        productName: b.productName || "Unknown",
        category: catName,
        totalWeight: weight,
        baleCount: 1,
        lostCount: b.status === "LOST" ? 1 : 0,
        productionPrice: productProductionPriceMap.get(pid) || 0,
        sellingPrice: productSellingPriceMap.get(pid) || 0,
      });
      target.set(pid, buildSetInput());
    }
  }

  const mainRows = Array.from(mainGrouped.values()).sort((a, b) => a.productName.localeCompare(b.productName));
  const wgRows = Array.from(wgGrouped.values()).sort((a, b) => a.productName.localeCompare(b.productName));
  const sortedBales = [...bales].sort((a, b) => (a.productName || "").localeCompare(b.productName || ""));

  const ExcelJS = (await import("exceljs")).default;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Factory System";
  workbook.created = new Date();

  const HEADER_BLUE = "FF1F4E79"; // dark navy
  const HEADER_PURPLE = "FF4B2D7F"; // dark purple for wiper/garbage sheet
  const HEADER_TEAL = "FF1D5F6A"; // dark teal for bale detail
  const ROW_ALT = "FFF5F8FF"; // very light blue alternating
  const ROW_WG_ALT = "FFFAF5FF"; // very light purple alternating
  const TOTAL_BG = "FFE8F0FE";

  const styleHeaderRow = (row: ExcelJS.Row, argbColor: string) => {
    row.height = 20;
    row.eachCell((cell: ExcelJS.Cell) => {
      cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: argbColor } };
      cell.alignment = { vertical: "middle", horizontal: "center", wrapText: false };
      cell.border = {
        bottom: { style: "medium", color: { argb: "FFD0D0D0" } },
      };
    });
  };

  const applyDataRow = (row: ExcelJS.Row, isAlt: boolean, altArgb: string) => {
    if (isAlt) {
      row.eachCell({ includeEmpty: false }, (cell: ExcelJS.Cell) => {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: altArgb } };
      });
    }
    row.eachCell({ includeEmpty: false }, (cell: ExcelJS.Cell) => {
      cell.alignment = { vertical: "middle" };
    });
  };

  const buildSummarySheet = (
    ws: ExcelJS.Worksheet,
    rows: GroupedRow[],
    label: string,
    headerColor: string,
    altColor: string
  ) => {
    const cols: Array<{ header: string; key: string; width: number }> = [
      { header: "Article Code", key: "articleCode", width: 18 },
      { header: "Product Name", key: "productName", width: 38 },
      { header: "Category", key: "category", width: 22 },
      { header: "Bales", key: "baleCount", width: 10 },
      ...(bookView ? [{ header: "Lost Bales", key: "lostCount", width: 14 }, { header: "Available Bales", key: "availableCount", width: 16 }] : []),
      { header: "Wt/Bale (kg)", key: "weightPerBale", width: 14 },
      { header: "Total KG", key: "totalWeight", width: 14 },
    ];
    if (includeCost) {
      cols.push({ header: "Rate (Cost)", key: "productionPrice", width: 14 });
      cols.push({ header: "Total Cost", key: "totalCostValue", width: 16 });
    }
    if (includeSellPrice) {
      cols.push({ header: "Sell Price", key: "sellingPrice", width: 14 });
      cols.push({ header: "Total Sell Value", key: "totalSellValue", width: 16 });
    }
    ws.columns = cols;
    styleHeaderRow(ws.getRow(1), headerColor);

    let totalBales = 0;
    let totalLost = 0;
    let totalKg: Decimal = new MoneyDecimal(0);
    let totalCost: Decimal = new MoneyDecimal(0);
    let totalSell: Decimal = new MoneyDecimal(0);
    rows.forEach((row, idx) => {
      const weight = toMoney(row.totalWeight);
      const wpb = row.baleCount > 0 ? weight.div(row.baleCount) : new MoneyDecimal(0);
      const tc = toMoney(row.productionPrice).times(row.baleCount);
      const ts = toMoney(row.sellingPrice).times(row.baleCount);
      totalBales += row.baleCount;
      totalLost += row.lostCount;
      totalKg = totalKg.plus(weight);
      totalCost = totalCost.plus(tc);
      totalSell = totalSell.plus(ts);

      const rd: Record<string, string | number> = {
        articleCode: row.articleCode,
        productName: row.productName,
        category: row.category,
        baleCount: row.baleCount,
        ...(bookView ? { lostCount: row.lostCount, availableCount: row.baleCount - row.lostCount } : {}),
        weightPerBale: cents(wpb),
        totalWeight: cents(weight),
      };
      if (includeCost) {
        rd.productionPrice = row.productionPrice;
        rd.totalCostValue = cents(tc);
      }
      if (includeSellPrice) {
        rd.sellingPrice = row.sellingPrice;
        rd.totalSellValue = cents(ts);
      }
      const exRow = ws.addRow(rd);
      applyDataRow(exRow, idx % 2 === 1, altColor);
      // Number formats
      exRow.getCell("baleCount").numFmt = INT_FMT;
      exRow.getCell("weightPerBale").numFmt = NUM_FMT;
      exRow.getCell("totalWeight").numFmt = NUM_FMT;
      if (includeCost) {
        exRow.getCell("productionPrice").numFmt = rateFmt;
        exRow.getCell("totalCostValue").numFmt = moneyFmt;
      }
      if (includeSellPrice) {
        exRow.getCell("sellingPrice").numFmt = rateFmt;
        exRow.getCell("totalSellValue").numFmt = moneyFmt;
      }
    });

    ws.addRow({});
    const td: Record<string, string | number> = {
      articleCode: "",
      productName: `TOTAL — ${rows.length} ${label}`,
      category: "",
      baleCount: totalBales,
      ...(bookView ? { lostCount: totalLost, availableCount: totalBales - totalLost } : {}),
      weightPerBale: "",
      totalWeight: cents(totalKg),
    };
    if (includeCost) {
      td.productionPrice = "";
      td.totalCostValue = cents(totalCost);
    }
    if (includeSellPrice) {
      td.sellingPrice = "";
      td.totalSellValue = cents(totalSell);
    }
    const tr = ws.addRow(td);
    tr.font = { bold: true };
    tr.eachCell({ includeEmpty: false }, (cell: ExcelJS.Cell) => {
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: TOTAL_BG } };
    });
    tr.getCell("baleCount").numFmt = INT_FMT;
    tr.getCell("totalWeight").numFmt = NUM_FMT;
    if (includeCost) tr.getCell("totalCostValue").numFmt = moneyFmt;
    if (includeSellPrice) tr.getCell("totalSellValue").numFmt = moneyFmt;

    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } };
    ws.views = [{ state: "frozen", ySplit: 1 }];
  };

  // Sheet 1: Stock Summary (main items only)
  const summarySheet = workbook.addWorksheet("Stock Summary");
  buildSummarySheet(summarySheet, mainRows, "products", HEADER_BLUE, ROW_ALT);

  // Sheet 2: Wipers & Garbage
  const wgSheet = workbook.addWorksheet("Wipers & Garbage");
  buildSummarySheet(wgSheet, wgRows, "items", HEADER_PURPLE, ROW_WG_ALT);
  return { sortedBales, workbook, HEADER_TEAL, ROW_ALT, TOTAL_BG, NUM_FMT, styleHeaderRow, applyDataRow };
}
