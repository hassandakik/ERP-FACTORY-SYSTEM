import { excelNumberFormat } from "@shared/universal-excel/numberFormats";
// Extracted from ./locationInventoryExportRoutes.ts
import ExcelJS from "exceljs";
import { db } from "../../../db";
import { factoryCategories, factoryBaleProducts, locations } from "@shared/schema";
import { eq, and, inArray } from "drizzle-orm";
import type Decimal from "decimal.js";
import { MoneyDecimal, toMoney } from "../../../lib/money";
import type { loadLocationInventoryExportBales } from "./loadLocationInventoryExportBales";

/** Cents for a worksheet cell, rounded half up from the exact value. */
export const cents = (value: Decimal) => value.toDecimalPlaces(2, MoneyDecimal.ROUND_HALF_UP).toNumber();

const NUM_FMT = excelNumberFormat("weight");
const moneyFmt = excelNumberFormat("money", { currencyCode: "USD" });
const rateFmt = excelNumberFormat("unit-price", { currencyCode: "USD" });
const INT_FMT = "#,##0";

export async function buildLocationInventoryExportWorkbook({
  bales,
  companyId,
  includeCost,
  bookView = false,
}: Pick<
  Extract<Awaited<ReturnType<typeof loadLocationInventoryExportBales>>, { done: false }>,
  "bales" | "companyId" | "includeCost"
> & { bookView?: boolean }) {
  // Build lookup maps
  const locationIds = [...new Set(bales.map((b) => b.erpLocationId).filter((id): id is number => id != null))];
  const locationRecords =
    locationIds.length > 0 ? await db.select().from(locations).where(inArray(locations.id, locationIds)) : [];
  const locationMap = new Map(locationRecords.map((l) => [l.id, l.name]));

  const productIds = [...new Set(bales.map((b) => b.productId).filter((id): id is number => id != null && id > 0))];
  const products =
    productIds.length > 0
      ? await db.select().from(factoryBaleProducts).where(inArray(factoryBaleProducts.id, productIds))
      : [];
  const categoryIds = [...new Set(products.map((p) => p.categoryId).filter((id): id is number => id != null))];
  const categories =
    categoryIds.length > 0
      ? await db
          .select()
          .from(factoryCategories)
          .where(and(eq(factoryCategories.companyId, companyId), inArray(factoryCategories.id, categoryIds)))
      : [];

  const categoryMap = new Map(categories.map((c) => [c.id, c.name]));
  const productCategoryNameMap = new Map(
    products.map((p) => [p.id, (p.categoryId === null ? undefined : categoryMap.get(p.categoryId)) || ""])
  );
  const productProductionPriceMap = new Map(products.map((p) => [p.id, toMoney(p.productionPrice)]));

  const isWiperOrGarbage = (catName: string) => {
    const n = catName.toLowerCase();
    return n.includes("wiper") || n.includes("garbage") || n.includes("rag");
  };

  const ExcelJS = (await import("exceljs")).default;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Factory System";
  workbook.created = new Date();

  const HEADER_BLUE = "FF1F4E79";
  const HEADER_PURPLE = "FF4B2D7F";
  const HEADER_TEAL = "FF1D5F6A";
  const ROW_ALT = "FFF5F8FF";
  const ROW_WG_ALT = "FFFAF5FF";
  const TOTAL_BG = "FFE8F0FE";

  const styleHeaderRow = (row: ExcelJS.Row, argbColor: string) => {
    row.height = 20;
    row.eachCell((cell: ExcelJS.Cell) => {
      cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: argbColor } };
      cell.alignment = { vertical: "middle", horizontal: "center" };
      cell.border = { bottom: { style: "medium", color: { argb: "FFD0D0D0" } } };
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

  // Group bales by locationId + productId, split main vs wiper/garbage
  type GroupedLocRow = {
    locationName: string;
    articleCode: string;
    productName: string;
    category: string;
    baleCount: number;
    lostCount: number;
    totalWeight: Decimal;
    productionPrice: Decimal;
  };
  const mainGrouped = new Map<string, GroupedLocRow>();
  const wgGrouped = new Map<string, GroupedLocRow>();

  for (const b of bales) {
    const locId = b.erpLocationId ?? 0;
    const pid = b.productId ?? 0;
    const key = `${locId}::${pid}`;
    const weight = toMoney(b.weightKg);
    const catName = productCategoryNameMap.get(pid) || b.category || "";
    const target = isWiperOrGarbage(catName) ? wgGrouped : mainGrouped;
    const existing = target.get(key);
    if (existing) {
      existing.totalWeight = existing.totalWeight.plus(weight);
      existing.baleCount += 1;
      existing.lostCount += b.status === "LOST" ? 1 : 0;
    } else {
      target.set(key, {
        locationName: locationMap.get(locId) || `Location #${locId}`,
        articleCode: b.articleCode || "",
        productName: b.productName || "Unknown",
        category: catName,
        totalWeight: weight,
        baleCount: 1,
        lostCount: b.status === "LOST" ? 1 : 0,
        productionPrice: productProductionPriceMap.get(pid) ?? new MoneyDecimal(0),
      });
    }
  }

  const sortRows = (rows: GroupedLocRow[]) =>
    rows.sort((a, b) => a.locationName.localeCompare(b.locationName) || a.productName.localeCompare(b.productName));

  const mainRows = sortRows(Array.from(mainGrouped.values()));
  const wgRows = sortRows(Array.from(wgGrouped.values()));

  // Helper: build a summary sheet (location-grouped)
  const buildSheet = (
    ws: ExcelJS.Worksheet,
    rows: GroupedLocRow[],
    label: string,
    headerColor: string,
    altColor: string
  ) => {
    const cols: Array<{ header: string; key: string; width: number }> = [
      { header: "Location", key: "locationName", width: 22 },
      { header: "Article Code", key: "articleCode", width: 18 },
      { header: "Product Name", key: "productName", width: 38 },
      { header: "Category", key: "category", width: 22 },
      { header: "Bales", key: "baleCount", width: 10 },
      ...(bookView
        ? [
            { header: "Lost Bales", key: "lostCount", width: 14 },
            { header: "Available Bales", key: "availableCount", width: 16 },
          ]
        : []),
      { header: "Wt/Bale (kg)", key: "weightPerBale", width: 14 },
      { header: "Total KG", key: "totalWeight", width: 14 },
    ];
    if (includeCost) {
      cols.push({ header: "Rate (Cost)", key: "productionPrice", width: 14 });
      cols.push({ header: "Total Cost", key: "totalValue", width: 16 });
    }
    ws.columns = cols;
    styleHeaderRow(ws.getRow(1), headerColor);

    let totalBales = 0;
    let totalLost = 0;
    let totalKg = new MoneyDecimal(0);
    let totalValue = new MoneyDecimal(0);
    let lastLoc = "";
    let altIdx = 0;

    for (const row of rows) {
      // Location separator row
      if (row.locationName !== lastLoc && lastLoc !== "") {
        const sepRow = ws.addRow({});
        sepRow.height = 6;
        altIdx = 0;
      }
      if (row.locationName !== lastLoc) {
        lastLoc = row.locationName;
      }

      const wpb = row.baleCount > 0 ? row.totalWeight.dividedBy(row.baleCount) : new MoneyDecimal(0);
      const tv = row.productionPrice.times(row.baleCount);
      totalBales += row.baleCount;
      totalLost += row.lostCount;
      totalKg = totalKg.plus(row.totalWeight);
      totalValue = totalValue.plus(tv);

      const rd: Record<string, string | number> = {
        locationName: row.locationName,
        articleCode: row.articleCode,
        productName: row.productName,
        category: row.category,
        baleCount: row.baleCount,
        ...(bookView ? { lostCount: row.lostCount, availableCount: row.baleCount - row.lostCount } : {}),
        weightPerBale: cents(wpb),
        totalWeight: cents(row.totalWeight),
      };
      if (includeCost) {
        rd.productionPrice = row.productionPrice.toNumber();
        rd.totalValue = cents(tv);
      }
      const exRow = ws.addRow(rd);
      applyDataRow(exRow, altIdx % 2 === 1, altColor);
      exRow.getCell("baleCount").numFmt = INT_FMT;
      exRow.getCell("weightPerBale").numFmt = NUM_FMT;
      exRow.getCell("totalWeight").numFmt = NUM_FMT;
      if (includeCost) {
        exRow.getCell("productionPrice").numFmt = rateFmt;
        exRow.getCell("totalValue").numFmt = moneyFmt;
      }
      altIdx++;
    }

    ws.addRow({});
    const td: Record<string, string | number> = {
      locationName: "GRAND TOTAL",
      articleCode: "",
      productName: `${rows.length} ${label} across ${locationRecords.length} locations`,
      category: "",
      baleCount: totalBales,
      ...(bookView ? { lostCount: totalLost, availableCount: totalBales - totalLost } : {}),
      weightPerBale: "",
      totalWeight: cents(totalKg),
    };
    if (includeCost) {
      td.productionPrice = "";
      td.totalValue = cents(totalValue);
    }
    const tr = ws.addRow(td);
    tr.font = { bold: true };
    tr.eachCell({ includeEmpty: false }, (cell: ExcelJS.Cell) => {
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: TOTAL_BG } };
    });
    tr.getCell("baleCount").numFmt = INT_FMT;
    tr.getCell("totalWeight").numFmt = NUM_FMT;
    if (includeCost) tr.getCell("totalValue").numFmt = moneyFmt;

    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } };
    ws.views = [{ state: "frozen", ySplit: 1 }];
  };

  // Sheet 1: Stock Summary (main items)
  const summarySheet = workbook.addWorksheet("Stock Summary");
  buildSheet(summarySheet, mainRows, "products", HEADER_BLUE, ROW_ALT);

  // Sheet 2: Wipers & Garbage
  const wgSheet = workbook.addWorksheet("Wipers & Garbage");
  buildSheet(wgSheet, wgRows, "items", HEADER_PURPLE, ROW_WG_ALT);
  return {
    locationMap,
    productCategoryNameMap,
    isWiperOrGarbage,
    workbook,
    HEADER_TEAL,
    ROW_ALT,
    NUM_FMT,
    styleHeaderRow,
    applyDataRow,
  };
}
