import {
  ALERT,
  KG_FMT,
  MUTED,
  NAVY_2,
  PALE,
  PCT_FMT,
  RATE_FMT,
  TEAL,
  TEXT,
  USD_FMT,
  WHITE,
  banner,
  color,
  dashboardCard,
  excelDate,
  header,
  styleData,
} from "./mixBatchCostExportGroupDailySupplierCosts";
import type { createMixBatchCostAnalysisWorkbook } from "./createMixBatchCostAnalysisWorkbook";
import { formatDatePattern } from "@/lib/format/dates";
import { factoryRawText } from "@/i18n/catalog/factory-raw";

type CostWorkbook = Awaited<ReturnType<typeof createMixBatchCostAnalysisWorkbook>>;

/** Bold bands for daily totals and a warning tint for rows that need a cost review. */
export function highlightSupplierTotals({ bySupplier }: CostWorkbook) {
  styleData(bySupplier, bySupplier.rowCount, 9);
  for (let r = 5; r <= bySupplier.rowCount; r++) {
    for (const c of [2, 3, 8, 9]) bySupplier.getRow(r).getCell(c).alignment = { horizontal: "left" };
    if (bySupplier.getCell(`B${r}`).value === "DAILY TOTAL") {
      for (let c = 1; c <= 9; c++) {
        const cell = bySupplier.getRow(r).getCell(c);
        cell.fill = color(NAVY_2);
        cell.font = { name: "Aptos", bold: true, color: { argb: WHITE } };
      }
    } else if (bySupplier.getCell(`I${r}`).value) {
      bySupplier.getCell(`I${r}`).fill = color(ALERT);
      bySupplier.getCell(`I${r}`).font = { name: "Aptos", bold: true, color: { argb: "FF9A3412" } };
    }
  }
}

/** One row per production day; the figures are formulas over the source sheet. */
export function writeDailyTotalsSheet({ days, daily, sourceDate, sourceKg, sourceCost, sourceReview }: CostWorkbook) {
  banner(
    daily,
    factoryRawText("factory-raw.dailyWeightedAverage"),
    factoryRawText("factory-raw.dailyCostTotalRecordedMix"),
    "G"
  );
  header(daily, [
    factoryRawText("factory-raw.productionDate"),
    factoryRawText("factory-raw.month"),
    factoryRawText("factory-raw.batches"),
    factoryRawText("factory-raw.totalKgMixed"),
    factoryRawText("factory-raw.totalCostUsd"),
    factoryRawText("factory-raw.avgCostKg"),
    factoryRawText("factory-raw.costReviewFlags"),
  ]);
  [20, 16, 14, 21, 23, 22, 21].forEach((width, index) => {
    daily.getColumn(index + 1).width = width;
  });
  days.forEach((item) => {
    const row = daily.addRow([excelDate(item.key), item.key.slice(0, 7), null, null, null, null, null]);
    const n = row.number;
    row.getCell(3).value = { formula: `COUNTIF(${sourceDate},A${n})`, result: item.count };
    row.getCell(4).value = { formula: `SUMIF(${sourceDate},A${n},${sourceKg})`, result: item.kg };
    row.getCell(5).value = { formula: `SUMIF(${sourceDate},A${n},${sourceCost})`, result: item.cost };
    row.getCell(6).value = { formula: `IFERROR(E${n}/D${n},0)`, result: item.kg > 0 ? item.cost / item.kg : 0 };
    row.getCell(7).value = { formula: `COUNTIFS(${sourceDate},A${n},${sourceReview},"?*")`, result: item.zeroCost };
    row.getCell(1).numFmt = "dd mmm yyyy";
    row.getCell(4).numFmt = KG_FMT;
    row.getCell(5).numFmt = USD_FMT;
    row.getCell(6).numFmt = RATE_FMT;
  });
  styleData(daily, daily.rowCount, 7);
}

/** One row per month with the change against the calendar month before it. */
export function writeMonthlyAverageSheet({
  months,

  monthly,
  sourceMonth,
  sourceKg,
  sourceCost,
  sourceReview,
}: CostWorkbook) {
  banner(
    monthly,
    factoryRawText("factory-raw.monthlyCostComparison"),
    factoryRawText("factory-raw.compareEveryMonthSTrue"),
    "G"
  );
  header(monthly, [
    factoryRawText("factory-raw.month"),
    factoryRawText("factory-raw.batches"),
    factoryRawText("factory-raw.totalKgMixed"),
    factoryRawText("factory-raw.totalCostUsd"),
    factoryRawText("factory-raw.avgCostKg"),
    factoryRawText("factory-raw.changeVsPriorMonth"),
    factoryRawText("factory-raw.costReviewFlags"),
  ]);
  [20, 15, 23, 24, 21, 25, 22].forEach((width, index) => {
    monthly.getColumn(index + 1).width = width;
  });
  months.forEach((item, index) => {
    const row = monthly.addRow([item.key, null, null, null, null, null, null]);
    const n = row.number;
    row.getCell(2).value = { formula: `COUNTIF(${sourceMonth},A${n})`, result: item.count };
    row.getCell(3).value = { formula: `SUMIF(${sourceMonth},A${n},${sourceKg})`, result: item.kg };
    row.getCell(4).value = { formula: `SUMIF(${sourceMonth},A${n},${sourceCost})`, result: item.cost };
    row.getCell(5).value = { formula: `IFERROR(D${n}/C${n},0)`, result: item.kg > 0 ? item.cost / item.kg : 0 };
    // Latest month is first, so the prior calendar month is the next row when present.
    const prior = months[index + 1];
    const priorDate = /^\d{4}-\d{2}$/.test(item.key) ? new Date(`${item.key}-01T12:00:00Z`) : null;
    if (priorDate) priorDate.setUTCMonth(priorDate.getUTCMonth() - 1);
    if (priorDate && prior && prior.key === priorDate.toISOString().slice(0, 7) && prior.kg > 0 && prior.cost > 0) {
      const delta = item.kg > 0 ? item.cost / item.kg / (prior.cost / prior.kg) - 1 : 0;
      row.getCell(6).value = { formula: `IFERROR(E${n}/E${n + 1}-1,0)`, result: Number.isFinite(delta) ? delta : 0 };
    } else {
      row.getCell(6).value = "—";
    }
    row.getCell(7).value = { formula: `COUNTIFS(${sourceMonth},A${n},${sourceReview},"?*")`, result: item.zeroCost };
    row.getCell(3).numFmt = KG_FMT;
    row.getCell(4).numFmt = USD_FMT;
    row.getCell(5).numFmt = RATE_FMT;
    row.getCell(6).numFmt = PCT_FMT;
  });
  styleData(monthly, monthly.rowCount, 7);
}

/** Summary cards for the chosen period and its daily breakdown. */
function reportPeriodLine(allTime: CostWorkbook["allTime"], month: CostWorkbook["month"]) {
  return factoryRawText("factory-raw.reportPeriodCreatedRecorded", {
    value: String(allTime ? factoryRawText("factory-raw.allTime2") : month),
    value2: formatDatePattern(new Date(), "dd/MM/yyyy"),
  });
}

function writeDashboardCards({ allTime, current, monthlyLinkedValue, weightedAverage, dashboard }: CostWorkbook) {
  const average = allTime
    ? { formula: "IFERROR(E6/C6,0)", result: weightedAverage }
    : monthlyLinkedValue("E", weightedAverage);
  dashboardCard(dashboard, "A5:B5", "A6:B7", factoryRawText("factory-raw.weightedAvgKg"), average, RATE_FMT);

  dashboardCard(
    dashboard,
    "C5:D5",
    "C6:D7",
    factoryRawText("factory-raw.totalKgMixed2"),
    monthlyLinkedValue("C", current?.kg || 0),
    KG_FMT
  );

  dashboardCard(
    dashboard,
    "E5:F5",
    "E6:F7",
    factoryRawText("factory-raw.totalRecordedCost"),
    monthlyLinkedValue("D", current?.cost || 0),
    USD_FMT
  );

  dashboardCard(
    dashboard,
    "G5:H5",
    "G6:H7",
    factoryRawText("factory-raw.mixBatches2"),
    monthlyLinkedValue("B", current?.count || 0),
    "#,##0"
  );
}

function styleDayRow(dashboard: CostWorkbook["dashboard"], r: number, zeroCost: boolean) {
  dashboard.getRow(r).height = 22;
  dashboard.getCell(`A${r}`).numFmt = "dd mmm";
  dashboard.getCell(`C${r}`).numFmt = KG_FMT;
  dashboard.getCell(`D${r}`).numFmt = USD_FMT;
  dashboard.getCell(`E${r}`).numFmt = RATE_FMT;
  dashboard.getCell(`G${r}`).numFmt = RATE_FMT;
  dashboard.getCell(`H${r}`).numFmt = PCT_FMT;
  for (let c = 1; c <= 8; c++) {
    const cell = dashboard.getRow(r).getCell(c);
    cell.fill = color(r % 2 ? PALE : WHITE);
    cell.font = { name: "Aptos", color: { argb: TEXT }, size: 10 };
  }
  if (zeroCost) dashboard.getCell(`F${r}`).fill = color(ALERT);
}

export function writeCostDashboard(book: CostWorkbook) {
  const { allTime, month, selectedDays, weightedAverage, previousAverage, dashboard } = book;
  banner(dashboard, factoryRawText("factory-raw.rawMaterialsCostIntelligence"), reportPeriodLine(allTime, month), "H");
  for (let c = 1; c <= 8; c++) dashboard.getColumn(c).width = 17;
  dashboard.getRow(5).height = 25;
  dashboard.getRow(6).height = 24;
  dashboard.getRow(7).height = 24;
  writeDashboardCards(book);
  dashboard.mergeCells("A9:H9");
  dashboard.getCell("A9").value =
    `${factoryRawText("factory-raw.dailyCostBreakdown")}  ·  ${allTime ? factoryRawText("factory-raw.allTime2") : month}`;
  dashboard.getCell("A9").font = { bold: true, size: 12, color: { argb: WHITE } };
  dashboard.getCell("A9").fill = color(TEAL);
  dashboard.getRow(9).height = 27;
  const dashHeaders = dashHeadersForWriteCostDashboard();
  dashHeaders.forEach((label, i) => {
    const cell = dashboard.getRow(11).getCell(i + 1);
    cell.value = label;
    cell.fill = color(NAVY_2);
    cell.font = { name: "Aptos", bold: true, color: { argb: WHITE }, size: 10 };
    cell.alignment = { wrapText: true };
  });
  dashboard.getRow(11).height = 29;
  selectedDays.forEach((item, index) => {
    const r = 12 + index;
    dashboard.getRow(r).values = [
      excelDate(item.key),
      item.count,
      item.kg,
      item.cost,
      item.kg > 0 ? item.cost / item.kg : 0,
      item.zeroCost || 0,
      !allTime && index === 0 ? previousAverage : null,
      !allTime && index === 0 && previousAverage > 0 ? weightedAverage / previousAverage - 1 : null,
    ];
    styleDayRow(dashboard, r, Boolean(item.zeroCost));
  });
  if (!selectedDays.length) {
    dashboard.mergeCells("A12:H12");
    dashboard.getCell("A12").value = factoryRawText("factory-raw.noProductionMixBatchesRecorded");
    dashboard.getCell("A12").font = { italic: true, color: { argb: MUTED } };
  }
  const footerRow = Math.max(14, 13 + selectedDays.length);
  dashboard.mergeCells(`A${footerRow}:H${footerRow}`);
  dashboard.getCell(`A${footerRow}`).value =
    "METHOD  •  Cost per KG = Σ stored batch total cost ÷ Σ original batch KG. Zero-cost/zero-weight rows are flagged. No historical values are repriced.";
  dashboard.getCell(`A${footerRow}`).font = { size: 9, italic: true, color: { argb: MUTED } };
  dashboard.getCell(`A${footerRow}`).alignment = { wrapText: true };
  dashboard.getRow(footerRow).height = 36;
  dashboard.views = [{ state: "frozen", ySplit: 11 }];
}

function dashHeadersForWriteCostDashboard() {
  return [
    factoryRawText("factory-raw.day"),
    factoryRawText("factory-raw.batches"),
    factoryRawText("factory-raw.kgMixed"),
    factoryRawText("factory-raw.costUsd"),
    factoryRawText("factory-raw.avgKg"),
    factoryRawText("factory-raw.review"),
    factoryRawText("factory-raw.priorMonthAvg"),
    factoryRawText("factory-raw.change"),
  ];
}
