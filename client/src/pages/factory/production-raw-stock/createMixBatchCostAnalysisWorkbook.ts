// Extracted from ./exportMixBatchCostAnalysis.ts
import { XL } from "@shared/reportColors";
import type ExcelJS from "exceljs";
import type { MixBatchRow } from "./MixBatchList";
import {
  ALERT,
  GOLD,
  KG_FMT,
  NAVY,
  RATE_FMT,
  TEAL,
  USD_FMT,
  banner,
  color,
  compileRows,
  excelDate,
  groupDailySupplierCosts,
  groupRows,
  header,
  numeric,
  styleData,
  textValue,
  type MixBatchCostSourceRow,
} from "./mixBatchCostExportGroupDailySupplierCosts";
import { factoryRawText } from "@/i18n/catalog/factory-raw";

type CompiledBatchRow = ReturnType<typeof compileRows>[number];

function addSourceDetailRow(sourceDetails: ExcelJS.Worksheet, source: MixBatchCostSourceRow, batch: CompiledBatchRow) {
  const kg = numeric(source.weightKg);
  const cost = numeric(source.totalCost);
  const row = sourceDetails.addRow([
    excelDate(batch.date),
    batch.code,
    textValue(source.supplierName || factoryRawText("factory-raw.unassignedSupplier")),
    textValue(source.categoryName || factoryRawText("factory-raw.uncategorized")),
    textValue(source.containerNumber || ""),
    kg,
    null,
    cost,
    source.sourceBatchId ?? "",
    kg <= 0 || cost <= 0
      ? factoryRawText("factory-raw.checkSourceCost")
      : !source.supplierId && !source.sourceBatchId
        ? factoryRawText("factory-raw.checkSupplier")
        : "",
  ]);
  row.getCell(7).value = { formula: `IFERROR(H${row.number}/F${row.number},0)`, result: kg > 0 ? cost / kg : 0 };
  row.getCell(1).numFmt = "dd mmm yyyy";
  row.getCell(6).numFmt = KG_FMT;
  row.getCell(7).numFmt = RATE_FMT;
  row.getCell(8).numFmt = USD_FMT;
}

/** Every supplier / container contribution of the original batches, with review flags. */
function fillSourceDetailsSheet(
  sourceDetails: ExcelJS.Worksheet,
  rows: CompiledBatchRow[],
  sources: MixBatchCostSourceRow[]
) {
  const batchById = new Map(rows.map((row) => [row.id, row]));
  const validSources = sources.flatMap((source) => {
    const batch = batchById.get(Number(source.mixBatchId));
    return batch ? [{ source, batch }] : [];
  });
  banner(
    sourceDetails,
    factoryRawText("factory-raw.mixBatchSourceDetails"),
    factoryRawText("factory-raw.everySupplierContainerContributionHistorical"),
    "J"
  );
  header(sourceDetails, [
    factoryRawText("factory-raw.date"),
    factoryRawText("factory-raw.batch"),
    factoryRawText("factory-raw.supplierSource"),
    factoryRawText("factory-raw.category"),
    factoryRawText("factory-raw.container"),
    factoryRawText("factory-raw.kg26"),
    factoryRawText("factory-raw.recordedKg"),
    factoryRawText("factory-raw.costUsd"),
    factoryRawText("factory-raw.sourceBatchId"),
    factoryRawText("factory-raw.review"),
  ]);
  [18, 24, 37, 26, 22, 19, 20, 23, 19, 25].forEach((width, i) => {
    sourceDetails.getColumn(i + 1).width = width;
  });
  for (const { source, batch } of validSources) addSourceDetailRow(sourceDetails, source, batch);
  styleData(sourceDetails, sourceDetails.rowCount, 10);
  for (let r = 5; r <= sourceDetails.rowCount; r++) {
    for (const c of [2, 3, 4, 5, 10]) sourceDetails.getRow(r).getCell(c).alignment = { horizontal: "left" };
    if (sourceDetails.getCell(`J${r}`).value) sourceDetails.getCell(`J${r}`).fill = color(ALERT);
  }
}

type CostSheet = Parameters<typeof banner>[0];

/** Left-align the text columns and highlight every row that needs a review. */
function flagReviewRows(detail: CostSheet) {
  for (let r = 5; r <= detail.rowCount; r++) {
    detail.getCell(`C${r}`).alignment = { horizontal: "left" };
    detail.getCell(`D${r}`).alignment = { horizontal: "left" };
    detail.getCell(`H${r}`).alignment = { horizontal: "left" };
    if (detail.getCell(`I${r}`).value) {
      detail.getCell(`I${r}`).fill = color(ALERT);
      detail.getCell(`I${r}`).font = { bold: true, color: { argb: XL.danger } };
    }
  }
}

export async function createMixBatchCostAnalysisWorkbook(
  batches: MixBatchRow[],
  requestedMonth: string,
  sources: MixBatchCostSourceRow[]
) {
  // Deferred heavy dependency: don't load ExcelJS on ordinary Raw Materials visits.
  const { ExcelJS, writeFile } = await import("@/lib/excelHelper");
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Dakzo Systems - Factory";
  workbook.title = "Raw Materials - Historical Mix Cost Analysis";
  workbook.calcProperties.fullCalcOnLoad = true;

  const rows = compileRows(batches);
  const months = groupRows(rows, "month");
  const days = groupRows(rows, "date");
  const allTime = requestedMonth === "all-time";
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(requestedMonth) ? requestedMonth : new Date().toISOString().slice(0, 7);
  const current = allTime
    ? {
        key: "all-time",
        count: rows.length,
        kg: rows.reduce((sum, r) => sum + r.kg, 0),
        cost: rows.reduce((sum, r) => sum + r.cost, 0),
        zeroCost: rows.filter((r) => !!r.flag).length,
      }
    : months.find((item) => item.key === month);
  const previousYear = Number(month.slice(0, 4));
  const previousMonthNum = Number(month.slice(5, 7)) - 1;
  const previousKey =
    previousMonthNum === 0 ? `${previousYear - 1}-12` : `${previousYear}-${String(previousMonthNum).padStart(2, "0")}`;
  const previous = months.find((item) => item.key === previousKey);
  const selectedDays = allTime ? days : days.filter((item) => item.key.startsWith(month));
  const dailySuppliers = groupDailySupplierCosts(batches, sources);
  const selectedMonthlyRow = months.findIndex((item) => item.key === month) + 5;
  const monthlyLinkedValue = (column: string, fallback: number): ExcelJS.CellValue =>
    allTime
      ? { formula: `SUM('Monthly Average'!${column}5:${column}${Math.max(5, months.length + 4)})`, result: fallback }
      : selectedMonthlyRow >= 5
        ? { formula: `'Monthly Average'!${column}${selectedMonthlyRow}`, result: fallback }
        : fallback;
  const resolveWeightedAverage = () => (current && current.kg > 0 ? current.cost / current.kg : 0);
  const weightedAverage = resolveWeightedAverage();
  const previousAverage = previous && previous.kg > 0 ? previous.cost / previous.kg : 0;
  const dashboard = workbook.addWorksheet("Dashboard", { properties: { tabColor: { argb: TEAL } } });
  const bySupplier = workbook.addWorksheet("Daily Supplier Costs", { properties: { tabColor: { argb: GOLD } } });
  const daily = workbook.addWorksheet("Daily Totals", { properties: { tabColor: { argb: GOLD } } });
  const monthly = workbook.addWorksheet("Monthly Average", { properties: { tabColor: { argb: TEAL } } });
  const sourceDetails = workbook.addWorksheet("Source Details", { properties: { tabColor: { argb: XL.muted } } });
  const detail = workbook.addWorksheet("Mix Batch Details", { properties: { tabColor: { argb: NAVY } } });

  // Details are the auditable source for all downstream Excel calculations.
  banner(
    detail,
    factoryRawText("factory-raw.mixBatchDetails"),
    factoryRawText("factory-raw.savedHistoricalValuationOriginalBatches"),
    "I"
  );
  header(detail, [
    factoryRawText("factory-raw.productionDate"),
    factoryRawText("factory-raw.month"),
    factoryRawText("factory-raw.batchCode"),
    factoryRawText("factory-raw.mixNameOrigins"),
    factoryRawText("factory-raw.mixedKg"),
    factoryRawText("factory-raw.recordedCostUsd"),
    factoryRawText("factory-raw.costPerKg2"),
    factoryRawText("factory-raw.status"),
    factoryRawText("factory-raw.review"),
  ]);
  [19, 14, 23, 39, 19, 23, 17, 17, 20].forEach((width, index) => {
    detail.getColumn(index + 1).width = width;
  });
  rows.forEach((item) => {
    const row = detail.addRow([
      excelDate(item.date),
      item.month,
      item.code,
      item.name,
      item.kg,
      item.cost,
      null,
      item.status,
      item.flag,
    ]);
    row.getCell(7).value = {
      formula: `IFERROR(F${row.number}/E${row.number},0)`,
      result: item.kg > 0 ? item.cost / item.kg : 0,
    };
    row.getCell(1).numFmt = "dd mmm yyyy";
    row.getCell(5).numFmt = KG_FMT;
    row.getCell(6).numFmt = USD_FMT;
    row.getCell(7).numFmt = RATE_FMT;
  });
  styleData(detail, detail.rowCount, 9);
  flagReviewRows(detail);

  const sourceEnd = Math.max(5, detail.rowCount);
  const sourceDate = `'Mix Batch Details'!$A$5:$A$${sourceEnd}`;
  const sourceMonth = `'Mix Batch Details'!$B$5:$B$${sourceEnd}`;
  const sourceKg = `'Mix Batch Details'!$E$5:$E$${sourceEnd}`;
  const sourceCost = `'Mix Batch Details'!$F$5:$F$${sourceEnd}`;
  const sourceReview = `'Mix Batch Details'!$I$5:$I$${sourceEnd}`;
  fillSourceDetailsSheet(sourceDetails, rows, sources);
  banner(
    bySupplier,
    factoryRawText("factory-raw.dailyCostBySupplier"),
    factoryRawText("factory-raw.separateHistoricalWeightedAverageCost"),
    "I"
  );
  header(bySupplier, [
    factoryRawText("factory-raw.date"),
    factoryRawText("factory-raw.supplierSource"),
    factoryRawText("factory-raw.category"),
    factoryRawText("factory-raw.batches"),
    factoryRawText("factory-raw.kgUsed"),
    factoryRawText("factory-raw.costUsd"),
    factoryRawText("factory-raw.avgUsdKg"),
    factoryRawText("factory-raw.containers"),
    factoryRawText("factory-raw.review"),
  ]);
  [19, 38, 26, 15, 21, 24, 21, 32, 30].forEach((width, i) => {
    bySupplier.getColumn(i + 1).width = width;
  });
  for (const day of days) {
    for (const source of dailySuppliers.filter((item) => item.date === day.key)) {
      const row = bySupplier.addRow([
        excelDate(day.key),
        source.supplierName,
        source.categoryName,
        source.batches,
        source.kg,
        source.cost,
        null,
        source.containers,
        source.review,
      ]);
      const resolveResult = () => (source.kg > 0 ? source.cost / source.kg : 0);
      row.getCell(7).value = {
        formula: `IFERROR(F${row.number}/E${row.number},0)`,
        result: resolveResult(),
      };
      row.getCell(1).numFmt = "dd mmm yyyy";
      row.getCell(5).numFmt = KG_FMT;
      row.getCell(6).numFmt = USD_FMT;
      row.getCell(7).numFmt = RATE_FMT;
    }
    const resolveDayZeroCostBatch = () =>
      day.zeroCost ? factoryRawText("factory-raw.batchReviewS", { zeroCost: String(day.zeroCost) }) : "";
    const total = bySupplier.addRow([
      excelDate(day.key),
      "DAILY TOTAL",
      "",
      day.count,
      day.kg,
      day.cost,
      null,
      "",
      resolveDayZeroCostBatch(),
    ]);
    total.getCell(7).value = {
      formula: `IFERROR(F${total.number}/E${total.number},0)`,
      result: day.kg > 0 ? day.cost / day.kg : 0,
    };
    total.getCell(1).numFmt = "dd mmm yyyy";
    total.getCell(5).numFmt = KG_FMT;
    total.getCell(6).numFmt = USD_FMT;
    total.getCell(7).numFmt = RATE_FMT;
  }
  return {
    writeFile,
    workbook,
    months,
    days,
    allTime,
    month,
    current,
    selectedDays,
    monthlyLinkedValue,
    weightedAverage,
    previousAverage,
    dashboard,
    bySupplier,
    daily,
    monthly,
    sourceDate,
    sourceMonth,
    sourceKg,
    sourceCost,
    sourceReview,
  };
}
