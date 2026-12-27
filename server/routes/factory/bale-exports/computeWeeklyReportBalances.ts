// Extracted from ./weekly-report.ts: a stage of weekly-report.
import { writeWorkbookBuffer } from "../../../lib/exportWorker/workbookWorker";
import { contentDisposition } from "../../../lib/contentDisposition";
import { toMoney } from "../../../lib/money";
import type { Response } from "express";
import type { weeklyReportStep, CatKey } from "./weeklyReportStep";
import { defined } from "@shared/defined";
import {
  aggregateWeeks,
  dayAmounts,
  groupDatesByWeek,
  rollWeeklyOpeningBalances,
} from "../../../services/factory/bale-exports/weeklyReportWeeks";

type WeeklyReportStepResult = Awaited<ReturnType<typeof weeklyReportStep>>;

export async function computeWeeklyReportBalances({
  weeklyInputs,
  res,
}: {
  weeklyInputs: Extract<WeeklyReportStepResult, { done: false }>;
  res: Response;
}) {
  const {
    rawStockRows,
    sourceSumByContainer,
    getCatKey,
    getCatName,
    consumptionByDate,
    catBalMap,
    manualRemoveByDate,
    stockInByDate,
    isoWeekKey,
    format,
    periodStart,
    mondayOfWeek,
    period,
  } = weeklyInputs;

  // 5b. Close the "no-source" gap: any container whose usedKg exceeds the sum of its tracked
  //     mix-batch sources has un-dated consumption. Attribute that gap to the container's
  //     offloadedAt date so the opening-balance formula always collapses to exactly zero.

  aggregateRawStock();

  // 5c. Merge manual REMOVE adjustments into consumptionByDate
  for (const [dateStr, catMap] of manualRemoveByDate) {
    const dm = dayAmounts(consumptionByDate, dateStr);
    for (const [ck, kg] of catMap) {
      dm.set(ck, (dm.get(ck) || 0) + kg);
    }
  }

  // 6. Build week map from ALL dates (for correct opening balance computation)
  const allDates = new Set<string>([...consumptionByDate.keys(), ...stockInByDate.keys()]);
  const weekMap = groupDatesByWeek(allDates, isoWeekKey);
  const sortedWeekKeys = [...weekMap.keys()].sort();

  if (sortedWeekKeys.length === 0) {
    if (format === "excel") {
      const ExcelJS = (await import("exceljs")).default;
      const wb = new ExcelJS.Workbook();
      const sh = wb.addWorksheet("Weekly Report");
      sh.addRow(["No data found"]);
      const xlsBuffer2 = await writeWorkbookBuffer(wb);
      res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      res.setHeader("Content-Disposition", contentDisposition("weekly-production-report.xlsx"));
      res.setHeader("Content-Length", xlsBuffer2.byteLength);
      return { done: true as const, value: res.end(xlsBuffer2) };
    }
    return { done: true as const, value: res.json({ message: "No data" }) };
  }

  // 7. Compute opening/closing balances forward from week 1 (all weeks, no filter yet)
  const allCatKeys = [...catBalMap.keys()];
  const {
    weekCons: weekConsumption,
    weekSI: weekStockIn,
    totSI: totalStockInAll,
    totC: totalConsumptionAll,
  } = aggregateWeeks(sortedWeekKeys, weekMap, consumptionByDate, stockInByDate);

  // Compute total stock-in and total consumption across ALL historical weeks so we can
  // back-calculate the true opening balance of the very first week.
  // Invariant: currentBalance = firstOpening + totalStockIn − totalConsumption
  // → firstOpening = currentBalance − totalStockIn + totalConsumption
  const firstOpening = new Map<CatKey, number>(
    allCatKeys.map((ck) => [
      ck,
      (catBalMap.get(ck)?.currentBalance || 0) - (totalStockInAll.get(ck) || 0) + (totalConsumptionAll.get(ck) || 0),
    ])
  );
  const openingBalances = rollWeeklyOpeningBalances({
    sortedWks: sortedWeekKeys,
    allCKs: allCatKeys,
    firstOpen: firstOpening,
    weekSI: weekStockIn,
    weekCons: weekConsumption,
  });

  // Apply period filter — only display weeks within the selected range.
  // We include a week if ANY of its activity dates falls on or after the period start.
  const displayWeekKeys = periodStart
    ? sortedWeekKeys.filter((wk) => {
        const dates = defined(weekMap.get(wk), "week dates");
        // Include the week if its LAST recorded date is >= period start,
        // OR if the week's Monday falls within the period (handles partially-started weeks)
        const lastDate = dates[dates.length - 1];
        const monDate = mondayOfWeek(dates[0]);
        return lastDate >= periodStart || monDate >= periodStart;
      })
    : sortedWeekKeys;

  const periodLabel: "This Week" | "This Month" | "This Year" | "All Time" =
    period === "week" ? "This Week" : period === "month" ? "This Month" : period === "year" ? "This Year" : "All Time";

  return {
    done: false as const,
    weekMap,
    allCatKeys,
    weekConsumption,
    weekStockIn,
    openingBalances,
    displayWeekKeys,
    periodLabel,
  };

  function aggregateRawStock() {
    for (const r of rawStockRows) {
      const cid = r.containerId as number;
      const actualUsed = toMoney(r.usedKg as string).toNumber();
      if (actualUsed <= 0) continue;
      const sourceTotal = sourceSumByContainer.get(cid) || 0;
      const gap = actualUsed - sourceTotal;
      if (gap <= 0.001) continue; // no gap or fully covered by sources

      const dateStr = (r.offloadedAt as Date).toISOString().slice(0, 10);
      const ck = getCatKey(r.categoryId as number | null);
      const catName = getCatName(r.categoryId as number | null);
      const dm = dayAmounts(consumptionByDate, dateStr);
      dm.set(ck, (dm.get(ck) || 0) + gap);
      if (!catBalMap.has(ck)) catBalMap.set(ck, { name: catName, currentBalance: 0 });
    }
  }
}
