import { XL } from "@shared/reportColors";
import { allSheets } from "@shared/universal-excel/sheetLayouts";
import { optionalSpecializedExcelAppearance } from "@/lib/excelAppearanceClient";
import type { UniversalExcelAppearance } from "@shared/universal-excel/design";
import { excelNumberFormat } from "@shared/universal-excel/numberFormats";
import { styleFactoryOperationalWorkbook } from "@shared/universal-excel/factoryOperationalStyle";
import type ExcelJS from "exceljs";
import { downloadBlob } from "@/lib/downloadBlob";
import { exportFileName } from "@/lib/exportFile";
import { factoryProductionText } from "@/i18n/catalog/factory-production";

export interface WeeklyBonusPaymentExportRow {
  reviewId: number | string;
  weekStart: string;
  weekEnd: string;
  workerId: number;
  workerName: string;
  targetBales: string;
  creditedBales: number;
  extraBales: string;
  approvedAmount: string;
  methodVersionId: number;
  decisionStatus: "approved" | "rejected";
  reviewedBy: string;
  reviewedAt: string;
  snapshot: {
    categories?: Array<{ categoryLabel: string; creditedBales: number }>;
    days?: Array<{ date: string; creditedBales: number; targetBales: string | null }>;
  } | null;
  paymentId: number | string | null;
  paymentStatus: "POSTED" | "REVERSED" | null;
  paymentDate: string | null;
  cashAccountName: string | null;
  voucherId: number | null;
  reversalVoucherId: number | null;
}
const NAVY = XL.brand,
  PALE = XL.panel,
  WHITE = XL.white;
const safeText = (text: string | null | undefined) => {
  const value = Array.from(String(text ?? ""), (char) => ((char.codePointAt(0) ?? 0) < 0x20 ? " " : char))
    .join("")
    .slice(0, 1000);
  return /^[=+\-@]/.test(value) ? "'" + value : value;
};
const money = (value: string | number) => Math.round(Number(value) * 100) / 100;
function setup(
  book: ExcelJS.Workbook,
  name: string,
  title: string,
  subtitle: string,
  { headers, widths, currencyCols }: SheetColumns
): ExcelJS.Worksheet {
  const sheet = book.addWorksheet(name);
  sheet.mergeCells(1, 1, 2, headers.length);
  const titleCell = sheet.getCell(1, 1);
  titleCell.value = title;
  titleCell.font = { name: "Aptos Display", bold: true, size: 16, color: { argb: WHITE } };
  titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: NAVY } };
  titleCell.alignment = { indent: 1, vertical: "middle" };
  sheet.getRow(1).height = 27;
  sheet.getRow(2).height = 18;
  sheet.mergeCells(3, 1, 3, headers.length);
  sheet.getCell(3, 1).value = subtitle;
  sheet.getCell(3, 1).font = { name: "Aptos", size: 10, color: { argb: NAVY } };
  sheet.getRow(3).height = 25;
  const heading = sheet.getRow(5);
  heading.values = headers;
  heading.height = 32;
  heading.eachCell((cell) => {
    cell.font = { name: "Aptos", bold: true, size: 10, color: { argb: WHITE } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: NAVY } };
    cell.alignment = { vertical: "middle", wrapText: true };
  });
  widths.forEach((v, i) => {
    sheet.getColumn(i + 1).width = v;
  });
  currencyCols.forEach((c) => {
    sheet.getColumn(c).numFmt = excelNumberFormat("money", {
      currencyCode: "USD",
      negativeStyle: "parentheses",
    }).replace(";(", ";[Red](");
  });
  sheet.views = [{ state: "frozen", ySplit: 5, showGridLines: false }];
  sheet.pageSetup = {
    paperSize: 9,
    orientation: "landscape",
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 },
  };
  return sheet;
}
function row(sheet: ExcelJS.Worksheet, values: Array<string | number | null>) {
  const r = sheet.addRow(values.map((v) => (typeof v === "string" ? safeText(v) : (v ?? ""))));
  r.height = 24;
  r.eachCell({ includeEmpty: true }, (c) => {
    c.font = { name: "Aptos", size: 10, color: { argb: NAVY } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: r.number % 2 ? PALE : WHITE } };
    c.alignment = { vertical: "middle", wrapText: true };
  });
}
function complete(sheet: ExcelJS.Worksheet, cols: number, note: string) {
  if (sheet.rowCount > 5)
    sheet.autoFilter = {
      from: { row: 5, column: 1 },
      to: { row: sheet.rowCount, column: cols },
    };
  const footer = sheet.rowCount + 2;
  sheet.mergeCells(footer, 1, footer, cols);
  sheet.getCell(footer, 1).value = note;
  sheet.getCell(footer, 1).font = { name: "Aptos", size: 10, italic: true };
  sheet.getRow(footer).height = 30;
}

/** One immutable worker/week row; never multiply category-level amounts or linked shares. */
function totalsByWorker(rows: WeeklyBonusPaymentExportRow[]) {
  const byWorker = new Map<
    number,
    { name: string; count: number; unpaid: number; paid: number; reversed: number; approved: number; rejected: number }
  >();
  for (const item of rows) {
    const rec = byWorker.get(item.workerId) ?? {
      name: item.workerName,
      count: 0,
      unpaid: 0,
      paid: 0,
      reversed: 0,
      approved: 0,
      rejected: 0,
    };
    rec.count++;
    const amt = money(item.approvedAmount);
    if (item.decisionStatus === "approved") {
      rec.approved++;
      if (item.paymentStatus === "POSTED") rec.paid += amt;
      else if (item.paymentStatus === "REVERSED") rec.reversed += amt;
      else rec.unpaid += amt;
    } else rec.rejected++;
    byWorker.set(item.workerId, rec);
  }
  return byWorker;
}

export function buildWeeklyBonusPaymentsWorkbook(
  rows: WeeklyBonusPaymentExportRow[],
  start: string,
  end: string,
  WorkbookCtor: new () => ExcelJS.Workbook,
  appearance?: UniversalExcelAppearance
): ExcelJS.Workbook {
  const book = new WorkbookCtor();
  book.creator = "Factory Production Targets";
  const subtitle = factoryProductionText("factory-production.mondayProductionWeeksTo", {
    start: String(start),
    end: String(end),
  });
  const detail = setup(
    book,
    "Weekly Bonus Audit",
    factoryProductionText("factory-production.productionTargetsWeeklyFlat"),
    subtitle,
    {
      headers: [
        factoryProductionText("factory-production.weekStart"),
        factoryProductionText("factory-production.weekEnd"),
        factoryProductionText("factory-production.worker"),
        factoryProductionText("factory-production.workerId"),
        factoryProductionText("factory-production.weeklyTarget2"),
        factoryProductionText("factory-production.creditedBales2"),
        factoryProductionText("factory-production.aboveTarget"),
        factoryProductionText("factory-production.categories2"),
        factoryProductionText("factory-production.flatBonusUsd2"),
        factoryProductionText("factory-production.decision"),
        factoryProductionText("factory-production.paymentStatus"),
        factoryProductionText("factory-production.paymentDate2"),
        factoryProductionText("factory-production.payingAccount"),
        factoryProductionText("factory-production.paymentVoucher"),
        factoryProductionText("factory-production.reversalVoucher"),
        factoryProductionText("factory-production.feeVersion"),
        factoryProductionText("factory-production.reviewer"),
        factoryProductionText("factory-production.reviewedAt"),
      ],
      widths: [16, 16, 32, 13, 17, 17, 17, 45, 19, 15, 17, 16, 26, 18, 18, 15, 26, 22],
      currencyCols: [9],
    }
  );
  const ordered = [...rows].sort(
    (a, b) =>
      a.weekStart.localeCompare(b.weekStart) || a.workerName.localeCompare(b.workerName) || a.workerId - b.workerId
  );
  for (const item of ordered) {
    const categories = (item.snapshot?.categories ?? [])
      .map((c) => c.categoryLabel + " (" + c.creditedBales + ")")
      .join(", ");
    row(detail, [
      item.weekStart,
      item.weekEnd,
      item.workerName,
      item.workerId,
      Number(item.targetBales),
      item.creditedBales,
      Number(item.extraBales),
      categories,
      money(item.approvedAmount),
      item.decisionStatus,
      paymentStatusText(item),
      item.paymentDate,
      item.cashAccountName,
      item.voucherId,
      item.reversalVoucherId,
      item.methodVersionId,
      item.reviewedBy,
      item.reviewedAt,
    ]);
  }
  complete(detail, 18, factoryProductionText("factory-production.everyRowIsOne"));
  const totals = setup(
    book,
    "Worker Totals",
    factoryProductionText("factory-production.weeklyBonusesWorkerTotals"),
    subtitle,
    {
      headers: [
        factoryProductionText("factory-production.worker"),
        factoryProductionText("factory-production.workerId"),
        factoryProductionText("factory-production.reviewedWeeks"),
        factoryProductionText("factory-production.approvedUnpaidUsd"),
        factoryProductionText("factory-production.paidUsd"),
        factoryProductionText("factory-production.reversedGrossUsd"),
        factoryProductionText("factory-production.approvedDecisions"),
        factoryProductionText("factory-production.rejectedDecisions"),
      ],
      widths: [33, 15, 18, 24, 18, 23, 20, 20],
      currencyCols: [4, 5, 6],
    }
  );
  const byWorker = totalsByWorker(rows);
  for (const [workerId, rec] of [...byWorker].sort((a, b) => a[1].name.localeCompare(b[1].name))) {
    row(totals, [
      rec.name,
      workerId,
      rec.count,
      money(rec.unpaid),
      money(rec.paid),
      money(rec.reversed),
      rec.approved,
      rec.rejected,
    ]);
  }
  complete(totals, 8, factoryProductionText("factory-production.paidPostedAndNot"));
  styleFactoryOperationalWorkbook(book, allSheets(book, { titleRow: 1, headerRow: 5 }), appearance);
  return book;
}

export async function exportWeeklyBonusPaymentsExcel(
  rows: WeeklyBonusPaymentExportRow[],
  start: string,
  end: string
): Promise<void> {
  const imported = await import("exceljs");
  const runtime = imported.default ?? imported;
  const workbook = buildWeeklyBonusPaymentsWorkbook(
    rows,
    start,
    end,
    runtime.Workbook,
    await optionalSpecializedExcelAppearance()
  );
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  downloadBlob(blob, exportFileName("weekly production bonuses", "xlsx", { from: start, to: end }));
}

type SheetColumns = {
  headers: string[];
  widths: number[];
  currencyCols: number[];
};

/** A recorded payment status as stored, otherwise whether the week is still owed. */
function paymentStatusText(item: WeeklyBonusPaymentExportRow) {
  if (item.paymentStatus) return item.paymentStatus;
  return item.decisionStatus === "approved"
    ? factoryProductionText("factory-production.unpaid2")
    : factoryProductionText("factory-production.notPayable");
}
