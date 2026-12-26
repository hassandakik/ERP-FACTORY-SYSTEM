/** The per-bale sheets of the all-locations inventory workbook. */
import { solidFill } from "../../../lib/excelSheet";
import { excelNumberFormat } from "@shared/universal-excel/numberFormats";
import { MoneyDecimal, sumMoney, toMoney } from "../../../lib/money";
import { cents, type buildLocationInventoryExportWorkbook } from "./buildLocationInventoryExportWorkbook";
import type { loadLocationInventoryExportBales } from "./loadLocationInventoryExportBales";

/** A stored amount as a number for a worksheet cell. */
const cell = (value: unknown) => toMoney(value as string).toNumber();

const usdRateFmt = excelNumberFormat("unit-price", { currencyCode: "USD", maximumFractionDigits: 8 });
const usdMoneyFmt = excelNumberFormat("money", { currencyCode: "USD" });

type Worksheet = ReturnType<
  Awaited<ReturnType<typeof buildLocationInventoryExportWorkbook>>["workbook"]["addWorksheet"]
>;
type LoadedBales = Extract<Awaited<ReturnType<typeof loadLocationInventoryExportBales>>, { done: false }>;
type DetailSheetInput = Pick<LoadedBales, "bales" | "includeCost"> & {
  showStatus: boolean;
  layout: Awaited<ReturnType<typeof buildLocationInventoryExportWorkbook>>;
};

export function addBaleDetailSheet({ bales, includeCost, showStatus, layout }: DetailSheetInput) {
  const {
    locationMap,
    productCategoryNameMap,
    isWiperOrGarbage,
    workbook,
    HEADER_TEAL,
    ROW_ALT,
    NUM_FMT,
    styleHeaderRow,
    applyDataRow,
  } = layout;
  // Sheet 3: Bale Details (main items only — no wipers/garbage)
  const baleSheet = workbook.addWorksheet("Bale Details");
  const baleCols: Array<{ header: string; key: string; width: number }> = [
    { header: "Location", key: "locationName", width: 22 },
    { header: "Bale Ref #", key: "referenceNumber", width: 24 },
    ...(showStatus ? [{ header: "Status", key: "status", width: 14 }] : []),
    { header: "Article Code", key: "articleCode", width: 18 },
    { header: "Product Name", key: "productName", width: 38 },
    { header: "Category", key: "category", width: 22 },
    { header: "Grade", key: "grade", width: 12 },
    { header: "Weight (kg)", key: "weightKg", width: 14 },
  ];
  if (includeCost) {
    baleCols.push({ header: "Cost/kg", key: "costPerKg", width: 14 });
    baleCols.push({ header: "Total Cost", key: "totalCost", width: 14 });
  }
  baleSheet.columns = baleCols;
  styleHeaderRow(baleSheet.getRow(1), HEADER_TEAL);

  const mainBales = bales.filter((b) => {
    const pid = b.productId ?? 0;
    const cat = productCategoryNameMap.get(pid) || b.category || "";
    return !isWiperOrGarbage(cat);
  });

  mainBales.forEach((b, idx) => {
    const locId = b.erpLocationId ?? 0;
    const pid = b.productId ?? 0;
    const rd: Record<string, string | number> = {
      locationName: locationMap.get(locId) || `Location #${locId}`,
      referenceNumber: b.referenceNumber,
      status: b.status,
      articleCode: b.articleCode || "",
      productName: b.productName || "",
      category: productCategoryNameMap.get(pid) || b.category || "",
      grade: b.grade || "",
      weightKg: cell(b.weightKg),
    };
    if (includeCost) {
      rd.costPerKg = cell(b.costPerKg);
      rd.totalCost = cell(b.totalCost);
    }
    const exRow = baleSheet.addRow(rd);
    applyDataRow(exRow, idx % 2 === 1, ROW_ALT);
    exRow.getCell("weightKg").numFmt = NUM_FMT;
    if (includeCost) {
      exRow.getCell("costPerKg").numFmt = usdRateFmt;
      exRow.getCell("totalCost").numFmt = usdMoneyFmt;
    }
  });

  baleSheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: baleCols.length } };
  baleSheet.views = [{ state: "frozen", ySplit: 1 }];
}

export function addGarbageDetailSheet({ bales, includeCost, showStatus, layout }: DetailSheetInput) {
  const { locationMap, productCategoryNameMap, isWiperOrGarbage, workbook, NUM_FMT, styleHeaderRow, applyDataRow } =
    layout;
  // Sheet 4: Garbage & Wiper Bale Details (individual ref numbers)
  const HEADER_ORANGE_ALL = "FF7B3F00";
  const ROW_WG_DETAIL_ALT_ALL = "FFFFF8F0";

  const garbageBalesAll = bales.filter((b) => {
    const pid = b.productId ?? 0;
    const cat = productCategoryNameMap.get(pid) || b.category || "";
    return isWiperOrGarbage(cat);
  });

  const garbageDetailSheetAll = workbook.addWorksheet("Garbage & Wiper Details");
  const garbageBaleColsAll: Array<{ header: string; key: string; width: number }> = [
    { header: "Location", key: "locationName", width: 22 },
    { header: "Bale Ref #", key: "referenceNumber", width: 24 },
    ...(showStatus ? [{ header: "Status", key: "status", width: 14 }] : []),
    { header: "Bale Code", key: "baleCode", width: 18 },
    { header: "Article Code", key: "articleCode", width: 18 },
    { header: "Product Name", key: "productName", width: 38 },
    { header: "Category", key: "category", width: 22 },
    { header: "Grade", key: "grade", width: 12 },
    { header: "Weight (kg)", key: "weightKg", width: 14 },
  ];
  if (includeCost) {
    garbageBaleColsAll.push({ header: "Cost/kg", key: "costPerKg", width: 14 });
    garbageBaleColsAll.push({ header: "Total Cost", key: "totalCost", width: 14 });
  }
  garbageDetailSheetAll.columns = garbageBaleColsAll;
  styleHeaderRow(garbageDetailSheetAll.getRow(1), HEADER_ORANGE_ALL);

  let gbTotalKgAll = new MoneyDecimal(0);
  garbageBalesAll.forEach((b, idx) => {
    const locId = b.erpLocationId ?? 0;
    const pid = b.productId ?? 0;
    const w = toMoney(b.weightKg);
    gbTotalKgAll = gbTotalKgAll.plus(w);
    const rd: Record<string, string | number> = {
      locationName: locationMap.get(locId) || `Location #${locId}`,
      referenceNumber: b.referenceNumber,
      status: b.status,
      baleCode: b.baleCode || "",
      articleCode: b.articleCode || "",
      productName: b.productName || "",
      category: productCategoryNameMap.get(pid) || b.category || "",
      grade: b.grade || "",
      weightKg: w.toNumber(),
    };
    if (includeCost) {
      rd.costPerKg = cell(b.costPerKg);
      rd.totalCost = cell(b.totalCost);
    }
    const exRow = garbageDetailSheetAll.addRow(rd);
    applyDataRow(exRow, idx % 2 === 1, ROW_WG_DETAIL_ALT_ALL);
    exRow.getCell("weightKg").numFmt = NUM_FMT;
    if (includeCost) {
      exRow.getCell("costPerKg").numFmt = usdRateFmt;
      exRow.getCell("totalCost").numFmt = usdMoneyFmt;
    }
  });

  if (garbageBalesAll.length > 0) {
    addGarbageTotalRow(garbageDetailSheetAll, garbageBalesAll, gbTotalKgAll, includeCost, NUM_FMT);
  }

  garbageDetailSheetAll.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: garbageBaleColsAll.length },
  };
  garbageDetailSheetAll.views = [{ state: "frozen", ySplit: 1 }];
}

function addGarbageTotalRow(
  garbageDetailSheetAll: Worksheet,
  garbageBalesAll: LoadedBales["bales"],
  gbTotalKgAll: InstanceType<typeof MoneyDecimal>,
  includeCost: boolean,
  NUM_FMT: string
) {
  const TOTAL_BG_ALL = "FFE8F0FE";
  garbageDetailSheetAll.addRow({});
  const gtd: Record<string, string | number> = {
    locationName: "GRAND TOTAL",
    referenceNumber: "",
    baleCode: "",
    articleCode: "",
    productName: `${garbageBalesAll.length} garbage/wiper bales`,
    category: "",
    grade: "",
    weightKg: cents(gbTotalKgAll),
  };
  if (includeCost) {
    gtd.costPerKg = "";
    gtd.totalCost = cents(sumMoney(garbageBalesAll.map((b) => b.totalCost)));
  }
  const gtr = garbageDetailSheetAll.addRow(gtd);
  gtr.font = { bold: true };
  gtr.eachCell({ includeEmpty: false }, (cell) => {
    cell.fill = solidFill(TOTAL_BG_ALL);
  });
  gtr.getCell("weightKg").numFmt = NUM_FMT;
  if (includeCost) gtr.getCell("totalCost").numFmt = usdMoneyFmt;
}
