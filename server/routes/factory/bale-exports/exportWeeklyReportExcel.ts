// Extracted from ./weekly-report.ts
import type { Request, Response } from "express";
import { weeklyReportStep } from "./weeklyReportStep";
import { computeWeeklyReportBalances } from "./computeWeeklyReportBalances";
import { defined } from "@shared/defined";
import { weekDaysFrom } from "./weeklyReportWeeks";

export async function exportWeeklyReportExcel(req: Request, res: Response) {
  const weeklyInputs = await weeklyReportStep({ req, res });
  if (weeklyInputs.done) return { done: true as const, value: weeklyInputs.value };
  const { format, mondayOfWeek, fmtDate, dayName, catBalMap, consumptionByDate } = weeklyInputs;
  const weeklyBalances = await computeWeeklyReportBalances({ weeklyInputs, res });
  if (weeklyBalances.done) return { done: true as const, value: weeklyBalances.value };
  const { displayWeekKeys, periodLabel, weekMap, openingBalances, weekStockIn, allCatKeys, weekConsumption } =
    weeklyBalances;

  // 8. Excel generation
  if (format === "excel") {
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    const sh = wb.addWorksheet("Weekly Report");

    const BLUE = "FF1E40AF";
    const LIGHT_BLUE = "FFE0EAFF";
    const DARK_GRAY = "FF374151";
    const TOTAL_BG = "FFD1FAE5";
    const BORDER_STYLE: import("exceljs").Border = { style: "thin", color: { argb: "FFD1D5DB" } };
    const BORDER_ALL = { top: BORDER_STYLE, left: BORDER_STYLE, bottom: BORDER_STYLE, right: BORDER_STYLE };

    sh.getColumn(1).width = 24;
    sh.getColumn(2).width = 14;
    sh.getColumn(3).width = 12;

    let row = 1;

    if (displayWeekKeys.length === 0) {
      const msgRow = sh.getRow(row);
      const msgCell = msgRow.getCell(1);
      msgCell.value = `No production data found for period: ${periodLabel}`;
      msgCell.font = { italic: true, size: 11 };
      sh.mergeCells(row, 1, row, 12);
      row++;
    }

    for (const wk of displayWeekKeys) {
      const dates = defined(weekMap.get(wk), "week dates");
      const monDate = mondayOfWeek(dates[0]);
      const weekDaysMoSa = weekDaysFrom(monDate);

      const totalCols = 3 + weekDaysMoSa.length + 2; // CATEGORY + Balance + StockIn + days + TOTAL + REMAINS

      // ── Title row ──
      const titleRow = sh.getRow(row);
      const titleText = `Week of ${fmtDate(monDate)} – ${fmtDate(weekDaysMoSa[6])}  |  ${wk}`;
      const titleCell = titleRow.getCell(1);
      titleCell.value = titleText;
      titleCell.font = { bold: true, size: 11, color: { argb: "FFFFFFFF" } };
      titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: BLUE } };
      titleCell.alignment = { horizontal: "center", vertical: "middle" };
      sh.mergeCells(row, 1, row, totalCols);
      titleRow.height = 22;
      row++;

      // ── Column header row ──
      const colHeaders = [
        "CATEGORY",
        "Balance",
        "Stock In",
        ...weekDaysMoSa.map((d) => `${dayName(d)}\n${fmtDate(d)}`),
        "TOTAL",
        "REMAINS",
      ];
      const headerRow = sh.getRow(row);
      colHeaders.forEach((h, ci) => {
        const cell = headerRow.getCell(ci + 1);
        cell.value = h;
        cell.font = { bold: true, size: 9, color: { argb: "FFFFFFFF" } };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: DARK_GRAY } };
        cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
        cell.border = BORDER_ALL;
      });
      // Set day column widths
      for (let di = 0; di < weekDaysMoSa.length; di++) {
        sh.getColumn(4 + di).width = 10;
      }
      sh.getColumn(4 + weekDaysMoSa.length).width = 11;
      sh.getColumn(5 + weekDaysMoSa.length).width = 12;
      headerRow.height = 28;
      row++;

      const opening = defined(openingBalances.get(wk), "week opening balances");
      const sMap = defined(weekStockIn.get(wk), "week stock-in");

      // Active categories this week: only include categories with actual activity
      // (stock-in or consumption). Categories with only a carry-over balance are hidden.
      const activeCats = allCatKeys
        .filter((ck) => {
          return (
            (defined(weekConsumption.get(wk), "week consumption").get(ck) || 0) > 0.001 || (sMap.get(ck) || 0) > 0.001
          );
        })
        .sort((a, b) => (catBalMap.get(a)?.name || "").localeCompare(catBalMap.get(b)?.name || ""));
      let weekTotalBalance = 0,
        weekTotalStockIn = 0,
        weekTotalTotal = 0,
        weekTotalRemains = 0;
      const weekTotalByDay = weekDaysMoSa.map(() => 0);
      for (const ck of activeCats) {
        const info = defined(catBalMap.get(ck), "category balance");
        const resolveOpenBal = () => opening.get(ck) || 0;
        const openBal = resolveOpenBal();
        const stockIn = sMap.get(ck) || 0;
        const dayVals = weekDaysMoSa.map((d) => consumptionByDate.get(d)?.get(ck) || 0);
        // Use authoritative weekConsumption (includes all 7 days) for TOTAL and REMAINS
        const total = defined(weekConsumption.get(wk), "week consumption").get(ck) || 0;
        const remains = openBal + stockIn - total;
        weekTotalBalance += openBal;
        weekTotalStockIn += stockIn;
        weekTotalTotal += total;
        weekTotalRemains += remains;
        dayVals.forEach((v, i) => {
          weekTotalByDay[i] += v;
        });
        const dataRow = sh.getRow(row);
        const resolveStockRound = () => (stockIn > 0.5 ? Math.round(stockIn) : null);
        const resolveRoundTotal = () => (Math.round(total) > 0 ? Math.round(total) : null);
        const resolveRoundOpenBal = () => Math.round(openBal) || 0;
        const vals: (string | number | null)[] = [
          info.name,
          resolveRoundOpenBal(),
          resolveStockRound(),
          ...dayVals.map((v) => (v > 0.5 ? Math.round(v) : null)),
          resolveRoundTotal(),
          Math.round(remains),
        ];
        vals.forEach((v, ci) => {
          const cell = dataRow.getCell(ci + 1);
          cell.value = v;
          cell.font = { size: 9 };
          cell.border = BORDER_ALL;
          if (ci === 0) {
            cell.font = { size: 9, bold: true };
            cell.alignment = { vertical: "middle" };
          } else {
            cell.alignment = { horizontal: "right", vertical: "middle" };
            cell.numFmt = "#,##0";
          }
          if (ci >= 3 && ci < 3 + weekDaysMoSa.length && typeof v === "number") {
            cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: LIGHT_BLUE } };
          }
        });
        dataRow.height = 16;
        row++;
      }
      // ── Totals row ──
      const totRow = sh.getRow(row);
      const resolveWeekTotalStockRound = () => (weekTotalStockIn > 0.5 ? Math.round(weekTotalStockIn) : null);
      const resolveRoundWeekTotal = () => (Math.round(weekTotalTotal) > 0 ? Math.round(weekTotalTotal) : null);
      const totVals: (string | number | null)[] = [
        "TOTAL",
        Math.round(weekTotalBalance),
        resolveWeekTotalStockRound(),
        ...weekTotalByDay.map((v) => (Math.round(v) > 0 ? Math.round(v) : null)),
        resolveRoundWeekTotal(),
        Math.round(weekTotalRemains),
      ];
      totVals.forEach((v, ci) => {
        const cell = totRow.getCell(ci + 1);
        cell.value = v;
        cell.font = { bold: true, size: 9 };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: TOTAL_BG } };
        cell.border = BORDER_ALL;
        if (ci === 0) {
          cell.alignment = { vertical: "middle" };
        } else {
          cell.alignment = { horizontal: "right", vertical: "middle" };
          cell.numFmt = "#,##0";
        }
      });
      totRow.height = 18;
      row++;
      row++; // blank gap between weeks
    }

    const xlsBuffer3 = Buffer.from(await wb.xlsx.writeBuffer());
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="weekly-production-report.xlsx"`);
    res.setHeader("Content-Length", xlsBuffer3.byteLength);
    return { done: true as const, value: res.end(xlsBuffer3) };
  }
  return {
    done: false as const,
    format,
    mondayOfWeek,
    fmtDate,
    dayName,
    catBalMap,
    consumptionByDate,
    displayWeekKeys,
    periodLabel,
    weekMap,
    openingBalances,
    weekStockIn,
    allCatKeys,
    weekConsumption,
  };
}
