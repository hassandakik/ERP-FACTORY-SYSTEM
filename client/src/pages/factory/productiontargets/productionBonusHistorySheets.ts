// Per-sheet builders for the production bonus workbook
// (see ./productionBonusHistoryExcel.ts for the workbook entry point).
import { XL } from "@shared/reportColors";
import { excelNumberFormat } from "@shared/universal-excel/numberFormats";
import type ExcelJS from "exceljs";
import type {
  ProductionTargetBonusHistoryRow,
  ProductionTargetBonusReport,
} from "@shared/productionTargetBonusReporting";
import { bonusMoneyToCents } from "@shared/productionTargetBonusReporting";
import { safeText, PALE, WHITE, DARK, makeSheet } from "./productionBonusHistoryExcelHelpers";
import { factoryProductionText } from "@/i18n/catalog/factory-production";

const amount = (value: string) => bonusMoneyToCents(value) / 100;

function append(
  sheet: ExcelJS.Worksheet,
  values: Array<string | number | null>,
  currency: string,
  moneyColumns: readonly number[]
): void {
  const row = sheet.addRow(values.map((value) => (typeof value === "string" ? safeText(value) : (value ?? ""))));
  const fmt = excelNumberFormat("money", { currencyCode: currency, negativeStyle: "parentheses" }).replace(
    ";(",
    ";[Red]("
  );
  for (const column of moneyColumns) row.getCell(column).numFmt = fmt;
  row.height = 24;
  row.eachCell({ includeEmpty: true }, (cell) => {
    cell.font = { name: "Aptos", size: 10, color: { argb: DARK } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: row.number % 2 ? PALE : WHITE } };
    cell.alignment = { vertical: "middle", wrapText: true };
    cell.border = { bottom: { style: "hair", color: { argb: XL.line } } };
  });
}

function finish(sheet: ExcelJS.Worksheet, columns: number, note: string): void {
  if (sheet.rowCount >= 6) {
    sheet.autoFilter = { from: { row: 5, column: 1 }, to: { row: sheet.rowCount, column: columns } };
  }
  const noteRow = sheet.rowCount + 2;
  sheet.mergeCells(noteRow, 1, noteRow, columns);
  const cell = sheet.getCell(noteRow, 1);
  cell.value = note;
  cell.font = { name: "Aptos", size: 10, italic: true, color: { argb: DARK } };
  cell.alignment = { vertical: "middle", wrapText: true };
  sheet.getRow(noteRow).height = 36;
  sheet.pageSetup.printTitlesRow = "1:5";
}

function statusAmounts(row: ProductionTargetBonusHistoryRow) {
  const value = amount(row.amount);
  return {
    proposed: row.status === "PENDING" ? value : 0,
    unpaid: row.status === "APPROVED" ? value : 0,
    paid: row.status === "POSTED" ? value : 0,
  };
}

export function addBonusOverviewSheet(
  book: ExcelJS.Workbook,
  checked: ProductionTargetBonusReport,
  subtitle: string
): void {
  const overview = makeSheet(
    book,
    "Bonus Overview",
    factoryProductionText("factory-production.productionBonusesOverview"),
    subtitle,
    [
      factoryProductionText("factory-production.currency"),
      factoryProductionText("factory-production.accepted"),
      factoryProductionText("factory-production.approvedUnpaid2"),
      factoryProductionText("factory-production.paidPosted"),
      factoryProductionText("factory-production.pendingProposal2"),
      factoryProductionText("factory-production.rejected"),
      factoryProductionText("factory-production.draft"),
      factoryProductionText("factory-production.awards"),
      factoryProductionText("factory-production.approved"),
      factoryProductionText("factory-production.paid"),
      factoryProductionText("factory-production.pending"),
    ],
    [16, 20, 23, 20, 22, 18, 16, 12, 13, 12, 12],
    [2, 3, 4, 5, 6, 7]
  );
  for (const row of checked.currencies) {
    append(
      overview,
      [
        row.currency,
        amount(row.accepted),
        amount(row.approvedUnpaid),
        amount(row.paid),
        amount(row.pendingProposed),
        amount(row.rejected),
        amount(row.draft),
        row.totalRows,
        row.approvedCount,
        row.paidCount,
        row.pendingCount,
      ],
      row.currency,
      [2, 3, 4, 5, 6, 7]
    );
  }
  finish(overview, 11, factoryProductionText("factory-production.acceptedApprovedUnpaidPosted"));
}

export function addWorkerTotalsSheet(
  book: ExcelJS.Workbook,
  checked: ProductionTargetBonusReport,
  subtitle: string
): void {
  const workers = makeSheet(
    book,
    "Worker Bonus Totals",
    factoryProductionText("factory-production.productionBonusesWorkers"),
    subtitle,
    [
      factoryProductionText("factory-production.worker"),
      factoryProductionText("factory-production.code"),
      factoryProductionText("factory-production.workerId"),
      factoryProductionText("factory-production.currency"),
      factoryProductionText("factory-production.accepted"),
      factoryProductionText("factory-production.approvedUnpaid2"),
      factoryProductionText("factory-production.paid"),
      factoryProductionText("factory-production.pendingProposal2"),
      factoryProductionText("factory-production.rejected"),
      factoryProductionText("factory-production.awards"),
      factoryProductionText("factory-production.paidItems"),
    ],
    [32, 18, 13, 14, 20, 23, 20, 22, 18, 13, 13],
    [5, 6, 7, 8, 9]
  );
  for (const w of checked.workers) {
    append(
      workers,
      [
        w.workerName,
        w.workerCode,
        w.workerId,
        w.currency,
        amount(w.accepted),
        amount(w.approvedUnpaid),
        amount(w.paid),
        amount(w.pendingProposed),
        amount(w.rejected),
        w.totalRows,
        w.paidCount,
      ],
      w.currency,
      [5, 6, 7, 8, 9]
    );
  }
  finish(workers, 11, factoryProductionText("factory-production.workerNamesAndMoney"));
}

export function addBonusHistorySheet(
  book: ExcelJS.Workbook,
  checked: ProductionTargetBonusReport,
  subtitle: string
): void {
  const history = makeSheet(
    book,
    "Bonus History",
    factoryProductionText("factory-production.productionBonusesAuditHistory"),
    subtitle,
    [
      factoryProductionText("factory-production.productionDate"),
      factoryProductionText("factory-production.awardId"),
      factoryProductionText("factory-production.worker"),
      factoryProductionText("factory-production.code"),
      factoryProductionText("factory-production.currency"),
      factoryProductionText("factory-production.targetBales"),
      factoryProductionText("factory-production.creditedBales2"),
      factoryProductionText("factory-production.aboveTarget"),
      factoryProductionText("factory-production.rateExtraBale2"),
      factoryProductionText("factory-production.amount"),
      factoryProductionText("factory-production.status"),
      factoryProductionText("factory-production.approvedAt"),
      factoryProductionText("factory-production.postedAt"),
      factoryProductionText("factory-production.paymentAccount"),
      factoryProductionText("factory-production.voucherId"),
      factoryProductionText("factory-production.voucherNumber"),
      factoryProductionText("factory-production.sourceSnapshot"),
    ],
    [18, 13, 29, 16, 13, 16, 18, 16, 20, 18, 16, 23, 23, 29, 15, 23, 24],
    [10]
  );
  for (const row of checked.rows) {
    append(
      history,
      [
        row.productionDate,
        row.id,
        row.workerNameSnapshot,
        row.workerCodeSnapshot,
        row.currency,
        row.targetBales,
        row.creditedBales,
        row.excessBales,
        row.bonusPerExtraBale,
        amount(row.amount),
        row.status,
        row.approvedAt,
        row.postedAt,
        row.paymentAccountNameSnapshot,
        row.paymentVoucherId,
        row.paymentVoucherNumber,
        row.productionSnapshotId,
      ],
      row.currency,
      [10]
    );
  }
  finish(history, 17, factoryProductionText("factory-production.rowsAreHistoricalAwards"));
}

export function addWorkerStatementsSheet(
  book: ExcelJS.Workbook,
  checked: ProductionTargetBonusReport,
  subtitle: string
): void {
  const statements = makeSheet(
    book,
    "Worker Statements",
    factoryProductionText("factory-production.productionBonusesWorkerStateme"),
    subtitle,
    [
      factoryProductionText("factory-production.worker"),
      factoryProductionText("factory-production.currency"),
      factoryProductionText("factory-production.date"),
      factoryProductionText("factory-production.awardId"),
      factoryProductionText("factory-production.status"),
      factoryProductionText("factory-production.balesCredited"),
      factoryProductionText("factory-production.aboveTarget"),
      factoryProductionText("factory-production.awardAmount"),
      factoryProductionText("factory-production.pendingProposal2"),
      factoryProductionText("factory-production.approvedUnpaid2"),
      factoryProductionText("factory-production.paid"),
      factoryProductionText("factory-production.paidOn"),
      factoryProductionText("factory-production.paymentSource"),
      factoryProductionText("factory-production.voucher3"),
    ],
    [30, 14, 18, 13, 15, 19, 18, 20, 22, 23, 18, 22, 28, 24],
    [8, 9, 10, 11]
  );
  const sorted = [...checked.rows].sort(
    (a, b) =>
      a.workerNameSnapshot.localeCompare(b.workerNameSnapshot) ||
      a.workerId - b.workerId ||
      a.currency.localeCompare(b.currency) ||
      a.productionDate.localeCompare(b.productionDate) ||
      a.id - b.id
  );
  for (const row of sorted) {
    const sums = statusAmounts(row);
    append(
      statements,
      [
        row.workerNameSnapshot,
        row.currency,
        row.productionDate,
        row.id,
        row.status,
        row.creditedBales,
        row.excessBales,
        amount(row.amount),
        sums.proposed,
        sums.unpaid,
        sums.paid,
        row.postedAt,
        row.paymentAccountNameSnapshot,
        row.paymentVoucherNumber || (row.paymentVoucherId ? String(row.paymentVoucherId) : ""),
      ],
      row.currency,
      [8, 9, 10, 11]
    );
  }
  finish(statements, 14, factoryProductionText("factory-production.statementsCoverBonusesEarned"));
}
