import { allSheets } from "@shared/universal-excel/sheetLayouts";
import { optionalSpecializedExcelAppearance } from "@/lib/excelAppearanceClient";
import type { UniversalExcelAppearance } from "@shared/universal-excel/design";
import { interfaceLocale } from "@/lib/format/formatSettings";
import { styleFactoryOperationalWorkbook } from "@shared/universal-excel/factoryOperationalStyle";
import type ExcelJS from "exceljs";
import { fetchProduction } from "../factoryProductionTargetsModel";
import { downloadBlob } from "@/lib/downloadBlob";
import { exportFileName } from "@/lib/exportFile";
import {
  NAVY,
  WHITE,
  buildWeeklyProductionData,
  getProductionRangeDates,
  prepareSheet,
  type ProductionReportDay,
} from "./buildWeeklyProductionData";
import { GREEN, appendBody, enableFilter, addNote } from "./productionWeeklyExcelHelpers";
import { factoryProductionText } from "@/i18n/catalog/factory-production";
export {
  ProductionDateRangeError,
  buildWeeklyProductionData,
  factoryProductionToday,
  getProductionRangeDates,
  splitTeamBales,
} from "./buildWeeklyProductionData";
export type { DailyTeamRecord, ProductionReportDay, WorkerDayRecord } from "./buildWeeklyProductionData";

function createWorkbook(
  data: ReturnType<typeof buildWeeklyProductionData>,
  start: string,
  end: string,
  WorkbookCtor: new () => ExcelJS.Workbook,
  appearance?: UniversalExcelAppearance
) {
  const book = new WorkbookCtor();
  book.creator = "Factory Production Targets";
  book.created = new Date();
  book.calcProperties.fullCalcOnLoad = true;
  const suffix = factoryProductionText("factory-production.selectedDatesTo", { start, end });

  // Put the per-worker totals first: this is the primary purpose of the export.
  const workerSheet = book.addWorksheet("Worker Totals");
  const overview = book.addWorksheet("Period Overview");
  prepareSheet(
    overview,
    factoryProductionText("factory-production.weeklyProductionOverview"),
    suffix,
    [
      factoryProductionText("factory-production.date"),
      factoryProductionText("factory-production.day"),
      factoryProductionText("factory-production.workers2"),
      factoryProductionText("factory-production.absent"),
      factoryProductionText("factory-production.target"),
      factoryProductionText("factory-production.absentTarget"),
      factoryProductionText("factory-production.expected"),
      factoryProductionText("factory-production.produced"),
      factoryProductionText("factory-production.difference"),
      factoryProductionText("factory-production.dayStatus"),
    ],
    [16, 16, 12, 12, 15, 17, 15, 15, 17, 18]
  );
  for (const day of data.summary) {
    const dayName = new Intl.DateTimeFormat(interfaceLocale(), { timeZone: "UTC", weekday: "long" }).format(
      new Date(day.date + "T12:00:00Z")
    );
    appendBody(
      overview,
      [
        day.date,
        dayName,
        day.workers,
        day.absent,
        day.target,
        day.absentTarget,
        day.expected,
        day.produced,
        day.difference,
        day.status,
      ],
      9,
      10
    );
  }
  const lastDailyRow = overview.rowCount;
  enableFilter(overview, 10, lastDailyRow);
  const total = overview.addRow([
    factoryProductionText("factory-production.periodTotal"),
    "",
    "",
    "",
    data.summary.reduce((sum, day) => sum + day.target, 0),
    data.summary.reduce((sum, day) => sum + day.absentTarget, 0),
    data.summary.reduce((sum, day) => sum + day.expected, 0),
    data.summary.reduce((sum, day) => sum + day.produced, 0),
    data.summary.reduce((sum, day) => sum + day.difference, 0),
    "",
  ]);
  total.height = 29;
  total.eachCell({ includeEmpty: true }, (cell) => {
    cell.font = { name: "Aptos", bold: true, size: 11, color: { argb: WHITE } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: NAVY } };
    if (typeof cell.value === "number") cell.numFmt = "0";
  });
  addNote(overview, factoryProductionText("factory-production.eachDateIsCalculated"), 10);

  const teamSheet = book.addWorksheet("Daily Teams");
  prepareSheet(
    teamSheet,
    factoryProductionText("factory-production.dailyProductionUniqueTeams"),
    suffix,
    [
      factoryProductionText("factory-production.date"),
      factoryProductionText("factory-production.category"),
      factoryProductionText("factory-production.workerS"),
      factoryProductionText("factory-production.codeS"),
      factoryProductionText("factory-production.linkOnDate"),
      factoryProductionText("factory-production.target"),
      factoryProductionText("factory-production.absentTarget"),
      factoryProductionText("factory-production.expected"),
      factoryProductionText("factory-production.produced"),
      factoryProductionText("factory-production.difference"),
      factoryProductionText("factory-production.attendance"),
      factoryProductionText("factory-production.creditedToWorkers"),
      factoryProductionText("factory-production.dayStatus"),
    ],
    [16, 22, 45, 21, 20, 14, 16, 14, 15, 16, 48, 48, 18]
  );
  for (const t of data.teams) {
    appendBody(
      teamSheet,
      [
        t.date,
        t.category,
        t.people,
        t.codes,
        t.team,
        t.target,
        t.absentTarget,
        t.expected,
        t.produced,
        t.difference,
        t.attendance,
        t.creditedBreakdown,
        t.dayStatus,
      ],
      10,
      13
    );
  }
  enableFilter(teamSheet, 13, teamSheet.rowCount);
  addNote(teamSheet, factoryProductionText("factory-production.oneRowRepresentsOne"), 13);

  const historySheet = book.addWorksheet("Worker Daily History");
  prepareSheet(
    historySheet,
    factoryProductionText("factory-production.workerAssignmentsDayBy"),
    suffix,
    [
      factoryProductionText("factory-production.date"),
      factoryProductionText("factory-production.worker"),
      factoryProductionText("factory-production.code"),
      factoryProductionText("factory-production.category"),
      factoryProductionText("factory-production.linkedWithThatDay"),
      factoryProductionText("factory-production.linkOnDate"),
      factoryProductionText("factory-production.individualTarget"),
      factoryProductionText("factory-production.attendance"),
      factoryProductionText("factory-production.soloProduced"),
      factoryProductionText("factory-production.linkedCredit"),
      factoryProductionText("factory-production.totalProduced"),
      factoryProductionText("factory-production.sharedTeamReference"),
      factoryProductionText("factory-production.dayStatus"),
    ],
    [16, 29, 17, 24, 42, 19, 19, 17, 18, 18, 19, 24, 18]
  );
  for (const h of data.history) {
    appendBody(
      historySheet,
      [
        h.date,
        h.name,
        h.code,
        h.category,
        h.linkedWith,
        h.team,
        h.target,
        h.status,
        h.soloProduced,
        h.linkedProduced,
        h.totalProduced,
        h.sharedTeamProduced,
        h.dayStatus,
      ],
      undefined,
      13
    );
  }
  enableFilter(historySheet, 13, historySheet.rowCount);
  addNote(historySheet, factoryProductionText("factory-production.sharedTeamReferenceRepeats"), 13);

  prepareSheet(
    workerSheet,
    factoryProductionText("factory-production.workerTotalBalesSelected"),
    suffix,
    [
      factoryProductionText("factory-production.worker"),
      factoryProductionText("factory-production.code"),
      factoryProductionText("factory-production.days"),
      factoryProductionText("factory-production.presentNew"),
      factoryProductionText("factory-production.absent"),
      factoryProductionText("factory-production.target"),
      factoryProductionText("factory-production.absentTarget"),
      factoryProductionText("factory-production.expected"),
      factoryProductionText("factory-production.unlinkedBales"),
      factoryProductionText("factory-production.linkedBalesCredit"),
      factoryProductionText("factory-production.totalProduced2"),
      factoryProductionText("factory-production.linkedDays"),
    ],
    [30, 18, 12, 17, 13, 16, 17, 16, 19, 21, 21, 15]
  );
  for (const w of data.workers) {
    appendBody(workerSheet, [
      w.name,
      w.code,
      w.days,
      w.present,
      w.absent,
      w.target,
      w.absentTarget,
      w.expected,
      w.soloProduced,
      w.linkedProduced,
      w.totalProduced,
      w.linkedDays,
    ]);
    const cell = workerSheet.getRow(workerSheet.rowCount).getCell(11);
    cell.font = { name: "Aptos", size: 11, bold: true, color: { argb: GREEN } };
  }
  enableFilter(workerSheet, 12, workerSheet.rowCount);
  const workerTotal = workerSheet.addRow([
    factoryProductionText("factory-production.allWorkers3"),
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    data.workers.reduce((sum, worker) => sum + worker.soloProduced, 0),
    data.workers.reduce((sum, worker) => sum + worker.linkedProduced, 0),
    data.workers.reduce((sum, worker) => sum + worker.totalProduced, 0),
    "",
  ]);
  workerTotal.height = 28;
  workerTotal.eachCell({ includeEmpty: true }, (cell) => {
    cell.font = { name: "Aptos", bold: true, size: 11, color: { argb: WHITE } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: NAVY } };
    if (typeof cell.value === "number") cell.numFmt = "0";
  });
  addNote(workerSheet, factoryProductionText("factory-production.totalProducedBalesFinalized"), 12);
  styleFactoryOperationalWorkbook(book, allSheets(book, { titleRow: 1, headerRow: 5 }), appearance);
  return book;
}

export async function exportWeeklyProductionExcel(
  start: string,
  end: string
): Promise<{ start: string; end: string; through: string }> {
  const dates = getProductionRangeDates(start, end);

  // Two daily requests at a time keeps larger date ranges from overwhelming the factory API.
  const days: ProductionReportDay[] = [];
  for (let i = 0; i < dates.length; i += 2) {
    const batch = await Promise.all(
      dates.slice(i, i + 2).map(async (date) => ({
        date,
        snapshot: await fetchProduction("daily", date, date),
      }))
    );
    days.push(...batch);
  }

  const data = buildWeeklyProductionData(days);
  const excelModule = await import("exceljs");
  const runtime = excelModule.default ?? excelModule;
  const workbook = createWorkbook(data, start, end, runtime.Workbook, await optionalSpecializedExcelAppearance());
  const raw = await workbook.xlsx.writeBuffer();
  const blob = new Blob([raw], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  downloadBlob(blob, exportFileName("production targets", "xlsx", { from: start, to: end }));
  return { start, end, through: end };
}
