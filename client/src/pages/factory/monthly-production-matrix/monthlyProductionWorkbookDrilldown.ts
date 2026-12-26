/** Self-contained worksheet navigation: Matrix → Workers → Daily Summary → Bale References. */
import type { ExcelJS } from "@/lib/excelHelper";
import type { MonthlyProductionExcelRow } from "./monthlyProductionExcelExport";
import {
  initializeSheet,
  numberFormat,
  numericSheetLink,
  section,
  styleDataRow,
  styleLink,
  subtotal,
  textSheetLink,
  weightFormat,
} from "./monthlyProductionWorkbookStyle";
import { factoryProductionText } from "@/i18n/catalog/factory-production";

export { numericSheetLink } from "./monthlyProductionWorkbookStyle";

export type MonthlyProductionExportBale = {
  baleId: number;
  productId: number;
  month: string;
  workerId: number;
  workerName: string;
  referenceNumber: string;
  baleCode: string;
  date: string;
  productName: string;
  weightKg: string;
  status: string;
  category: string;
  grade: string;
  locationName: string;
};

type Period = string; // YYYY-MM or ALL (all exported months)
const ALL = "ALL";

export const matrixPeriodKey = (productId: number, period: string): string => productId + "|" + period;
const workerPeriodKey = (productId: number, workerId: number, period: Period) =>
  productId + "|" + workerId + "|" + period;
const referenceDateKey = (productId: number, workerId: number, date: string) => productId + "|" + workerId + "|" + date;

function groupedByWorker(bales: MonthlyProductionExportBale[]) {
  const groups = new Map<number, MonthlyProductionExportBale[]>();
  for (const bale of bales) {
    const existing = groups.get(bale.workerId) ?? [];
    existing.push(bale);
    groups.set(bale.workerId, existing);
  }
  return [...groups.entries()].sort(
    (a, b) => b[1].length - a[1].length || a[1][0].workerName.localeCompare(b[1][0].workerName)
  );
}

function sumWeight(bales: MonthlyProductionExportBale[]): number {
  return bales.reduce((sum, bale) => sum + Number(bale.weightKg || 0), 0);
}

function prepareSheets(
  workersSheet: ExcelJS.Worksheet,
  dailySheet: ExcelJS.Worksheet,
  referenceSheet: ExcelJS.Worksheet
) {
  initializeSheet(
    workersSheet,
    factoryProductionText("factory-production.productionByWorker"),
    [
      factoryProductionText("factory-production.worker"),
      factoryProductionText("factory-production.bales8"),
      factoryProductionText("factory-production.weightKg2"),
      factoryProductionText("factory-production.article"),
      factoryProductionText("factory-production.period"),
      factoryProductionText("factory-production.openDailyList"),
    ],
    [33, 16, 18, 18, 25, 21]
  );
  initializeSheet(
    dailySheet,
    factoryProductionText("factory-production.dailyBaleProduction"),
    [
      factoryProductionText("factory-production.date"),
      factoryProductionText("factory-production.productName2"),
      factoryProductionText("factory-production.qty"),
      factoryProductionText("factory-production.weightKg2"),
      factoryProductionText("factory-production.month"),
      factoryProductionText("factory-production.openReferences"),
    ],
    [18, 40, 14, 18, 18, 22]
  );
  initializeSheet(
    referenceSheet,
    factoryProductionText("factory-production.individualBaleReferences"),
    [
      factoryProductionText("factory-production.product"),
      factoryProductionText("factory-production.worker"),
      factoryProductionText("factory-production.month"),
      factoryProductionText("factory-production.date"),
      factoryProductionText("factory-production.referenceNumber2"),
      factoryProductionText("factory-production.baleCode"),
      factoryProductionText("factory-production.qty"),
      factoryProductionText("factory-production.weightKg2"),
      factoryProductionText("factory-production.status"),
      factoryProductionText("factory-production.category"),
      factoryProductionText("factory-production.grade"),
      factoryProductionText("factory-production.location"),
    ],
    [37, 30, 15, 17, 21, 18, 9, 16, 19, 22, 18, 26]
  );
}

export function buildProductionDrilldownSheets(
  workbook: ExcelJS.Workbook,
  products: MonthlyProductionExcelRow[],
  months: string[],
  monthLabels: string[],
  bales: MonthlyProductionExportBale[]
): Map<string, number> {
  const workersSheet = workbook.addWorksheet("Worker Breakdown");
  const dailySheet = workbook.addWorksheet("Daily Summary");
  const referenceSheet = workbook.addWorksheet("Bale References");
  prepareSheets(workersSheet, dailySheet, referenceSheet);

  const productPositions = new Map(products.map((product, index) => [product.productId, index]));
  const sorted = [...bales].sort(
    (a, b) =>
      (productPositions.get(a.productId) ?? 99999) - (productPositions.get(b.productId) ?? 99999) ||
      a.workerId - b.workerId ||
      b.date.localeCompare(a.date) ||
      a.referenceNumber.localeCompare(b.referenceNumber)
  );

  const baleReferenceAnchor = new Map<string, number>();
  groupBales(sorted, baleReferenceAnchor, referenceSheet);

  const byProduct = new Map<number, MonthlyProductionExportBale[]>();
  for (const bale of sorted) {
    const existing = byProduct.get(bale.productId) ?? [];
    existing.push(bale);
    byProduct.set(bale.productId, existing);
  }
  // Daily sheets are created before worker summaries so the latter can link to
  // their exact section. ALL contains the same bales, summarized across months.
  const dailyAnchors = new Map<string, number>();
  for (const [productIndex, product] of products.entries()) {
    const productBales = byProduct.get(product.productId) ?? [];
    if (!productBales.length) continue;
    const periods = [...months.filter((month) => productBales.some((bale) => bale.month === month)), ALL];
    const updateDailyAnchors = () => {
      for (const period of periods) {
        const forPeriod = period === ALL ? productBales : productBales.filter((bale) => bale.month === period);
        const workerGroups = groupedByWorker(forPeriod);
        for (const [workerId, workerBales] of workerGroups) {
          const key = workerPeriodKey(product.productId, workerId, period);
          const anchor = section(
            dailySheet,
            product.name +
              " • " +
              workerBales[0].workerName +
              " • " +
              (period === ALL
                ? factoryProductionText("factory-production.allSelectedMonths")
                : monthLabels[months.indexOf(period)]),
            7 + productIndex
          );
          dailyAnchors.set(key, anchor);
          buildDailySummary(workerBales, dailySheet, product, baleReferenceAnchor, workerId);
          subtotal(dailySheet, "TOTAL", workerBales.length, sumWeight(workerBales));
        }
      }
    };
    updateDailyAnchors();
  }
  const matrixAnchors = new Map<string, number>();
  for (const [productIndex, product] of products.entries()) {
    const productBales = byProduct.get(product.productId) ?? [];
    if (!productBales.length) continue;
    const periods = [...months.filter((month) => productBales.some((bale) => bale.month === month)), ALL];
    const updateMatrixAnchors = () => {
      for (const period of periods) {
        const forPeriod = period === ALL ? productBales : productBales.filter((bale) => bale.month === period);
        const matrixCellRow = 7 + productIndex;
        const anchor = section(
          workersSheet,
          product.name +
            " • " +
            (period === ALL
              ? factoryProductionText("factory-production.allSelectedMonths")
              : monthLabels[months.indexOf(period)]),
          matrixCellRow
        );
        matrixAnchors.set(matrixPeriodKey(product.productId, period), anchor);
        for (const [workerId, workerBales] of groupedByWorker(forPeriod)) {
          const destination = dailyAnchors.get(workerPeriodKey(product.productId, workerId, period));
          if (destination == null)
            throw new Error(factoryProductionText("factory-production.missingWorkerDailySummary"));
          const row = workersSheet.addRow([
            workerBales[0].workerName,
            workerBales.length,
            sumWeight(workerBales),
            product.articleCode,
            period === ALL
              ? factoryProductionText("factory-production.allSelectedMonths")
              : monthLabels[months.indexOf(period)],
            factoryProductionText("factory-production.viewDailyProduction"),
          ]);
          styleDataRow(workersSheet, row.number);
          row.getCell(2).value = numericSheetLink("Daily Summary", destination, workerBales.length);
          row.getCell(6).value = textSheetLink(
            "Daily Summary",
            destination,
            factoryProductionText("factory-production.viewDailyProduction")
          );
          styleLink(row.getCell(2));
          styleLink(row.getCell(6));
          row.getCell(2).numFmt = numberFormat;
          row.getCell(3).numFmt = weightFormat;
        }
        subtotal(workersSheet, "TOTAL", forPeriod.length, sumWeight(forPeriod));
      }
    };
    updateMatrixAnchors();
  }

  // Keep page setup bounded for report consumers that print the extra sheets.
  for (const sheet of [workersSheet, dailySheet, referenceSheet]) {
    sheet.pageSetup.printArea = "A1:" + sheet.getColumn(sheet.columnCount).letter + Math.max(3, sheet.rowCount);
  }
  return matrixAnchors;
}

function buildDailySummary(
  workerBales: MonthlyProductionExportBale[],
  dailySheet: ExcelJS.Worksheet,
  product: MonthlyProductionExcelRow,
  baleReferenceAnchor: Map<string, number>,
  workerId: number
) {
  const daily = new Map<string, MonthlyProductionExportBale[]>();
  for (const bale of workerBales) {
    const items = daily.get(bale.date) ?? [];
    items.push(bale);
    daily.set(bale.date, items);
  }
  for (const [date, items] of [...daily.entries()].sort((a, b) => b[0].localeCompare(a[0]))) {
    const row = dailySheet.addRow([
      date,
      product.name,
      items.length,
      sumWeight(items),
      items[0].month,
      factoryProductionText("factory-production.viewBales"),
    ]);
    styleDataRow(dailySheet, row.number);
    const refRow = baleReferenceAnchor.get(referenceDateKey(product.productId, workerId, date));
    if (refRow == null)
      throw new Error(factoryProductionText("factory-production.unableToLocateBale", { date: String(date) }));
    row.getCell(3).value = numericSheetLink("Bale References", refRow, items.length);
    row.getCell(6).value = textSheetLink(
      "Bale References",
      refRow,
      factoryProductionText("factory-production.viewReferences")
    );
    styleLink(row.getCell(3));
    styleLink(row.getCell(6));
    row.getCell(3).numFmt = numberFormat;
    row.getCell(4).numFmt = weightFormat;
  }
}

function groupBales(
  sorted: MonthlyProductionExportBale[],
  baleReferenceAnchor: Map<string, number>,
  referenceSheet: ExcelJS.Worksheet
) {
  for (const bale of sorted) {
    const key = referenceDateKey(bale.productId, bale.workerId, bale.date);
    if (!baleReferenceAnchor.has(key)) baleReferenceAnchor.set(key, referenceSheet.rowCount + 1);
    const row = referenceSheet.addRow([
      bale.productName,
      bale.workerName,
      bale.month,
      bale.date,
      bale.referenceNumber,
      bale.baleCode,
      1,
      Number(bale.weightKg),
      bale.status,
      bale.category,
      bale.grade,
      bale.locationName,
    ]);
    // The detailed worksheet is intentionally lightly styled for large exports.
    row.getCell(7).numFmt = numberFormat;
    row.getCell(8).numFmt = weightFormat;
  }
  referenceSheet.autoFilter = {
    from: { row: 3, column: 1 },
    to: { row: Math.max(3, referenceSheet.rowCount), column: 12 },
  };
}
