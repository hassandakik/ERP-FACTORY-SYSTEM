import { excelNumberFormat } from "@shared/universal-excel/numberFormats";
// Extracted from ./statement-excel.ts
import { toArrayBuffer } from "../../../lib/bufferCompatibility";
import { MoneyDecimal } from "../../../lib/money";
import path from "path";
import fs from "fs";
import type { loadCustomerStatementExcelRows } from "./loadCustomerStatementExcelRows";

export async function buildCustomerStatementWorkbook({
  rows,
  bfCombined,
  bfLedger,
  customer,
  openingBalance,
  openingSide,
  dateFromXlsx,
  dateToXlsx,
  destFilterXlsx,
  bfRunningXlsx,
}: Pick<
  Extract<Awaited<ReturnType<typeof loadCustomerStatementExcelRows>>, { done: false }>,
  | "rows"
  | "bfCombined"
  | "bfLedger"
  | "customer"
  | "openingBalance"
  | "openingSide"
  | "dateFromXlsx"
  | "dateToXlsx"
  | "destFilterXlsx"
  | "bfRunningXlsx"
>) {
  const totalDrExact = rows.reduce((sum, r) => sum.plus(MoneyDecimal.max(r.combinedEffect, 0)), new MoneyDecimal(0));
  const totalCrExact = rows.reduce(
    (sum, r) => sum.plus(MoneyDecimal.max(r.combinedEffect.negated(), 0)),
    new MoneyDecimal(0)
  );
  const totalDr = totalDrExact.toNumber();
  const totalCr = totalCrExact.toNumber();
  const closingCombined = bfCombined.plus(totalDrExact).minus(totalCrExact);
  const closingLedger = rows.reduce((sum, r) => sum.plus(r.ledgerEffect), bfLedger);
  const closingNotInLedger = closingCombined.minus(closingLedger);
  const closingBalance = closingCombined.abs().toNumber();
  const closingBalanceSide = closingCombined.lessThan(0) ? "Cr" : "Dr";

  const txLabel = (type: string) => {
    const map: Record<string, string> = {
      SALE: "Sale",
      PAYMENT: "Payment",
      RECEIPT: "Receipt",
      ADJUSTMENT: "Adjustment",
      JOURNAL: "Journal",
      OPENING_BALANCE: "Opening Bal.",
    };
    return map[type] || type.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  };
  const numFmt = excelNumberFormat("money", { currencyCode: "USD" });
  const navyFill = { type: "pattern" as const, pattern: "solid" as const, fgColor: { argb: "FF1F3864" } };
  const lightBlueFill = { type: "pattern" as const, pattern: "solid" as const, fgColor: { argb: "FFEFF3FB" } };
  const greyFill = { type: "pattern" as const, pattern: "solid" as const, fgColor: { argb: "FFF5F5F5" } };
  const allBorders = {
    top: { style: "thin" as const },
    bottom: { style: "thin" as const },
    left: { style: "thin" as const },
    right: { style: "thin" as const },
  };

  const ExcelJS = (await import("exceljs")).default;
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Statement");

  sheet.columns = [
    { key: "date", width: 14 },
    { key: "type", width: 16 },
    { key: "desc", width: 28 },
    { key: "destination", width: 22 },
    { key: "dr", width: 16 },
    { key: "cr", width: 16 },
    { key: "note", width: 30 },
  ];
  // Rows 1–5+: Customer info block with Dakzo Systems branding
  try {
    const stmtLogo = path.join(process.cwd(), "server", "hmd-logo.png");
    if (fs.existsSync(stmtLogo)) {
      const slBuf = fs.readFileSync(stmtLogo);
      const slId = workbook.addImage({ buffer: toArrayBuffer(slBuf), extension: "jpeg" });
      const slRow = sheet.addRow([]);
      slRow.height = 90;
      sheet.addImage(slId, { tl: { col: 1.9, row: 0 }, ext: { width: 300, height: 90 } });
      sheet.mergeCells(`A1:G1`);
    }
  } catch {
    // Failure here is non-fatal and the surrounding flow continues deliberately.
  }
  const r1 = sheet.addRow(["DAKZO SYSTEMS"]);
  r1.getCell(1).font = { bold: true, size: 14, color: { argb: "FF1F3864" } };
  sheet.mergeCells(`A${r1.number}:G${r1.number}`);
  const r2 = sheet.addRow(["Account Statement"]);
  r2.getCell(1).font = { bold: true, size: 11 };
  sheet.mergeCells(`A${r2.number}:G${r2.number}`);
  const resolveCustomerCustomerLegalName = () => `Customer: ${customer.legalName}   |   Code: ${customer.code || "—"}   |   Phone: ${customer.phone || "—"}`;
  const r3 = sheet.addRow([
    resolveCustomerCustomerLegalName(),
  ]);
  sheet.mergeCells(`A${r3.number}:G${r3.number}`);
  const r4 = sheet.addRow([
    `Opening Balance: ${openingBalance.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${openingSide}`,
  ]);
  sheet.mergeCells(`A${r4.number}:G${r4.number}`);
  const matchesXlsxDestFilter = () => dateFromXlsx || dateToXlsx || destFilterXlsx;
  if (matchesXlsxDestFilter()) {
    const periodParts = statementPeriod(dateFromXlsx, dateToXlsx, destFilterXlsx);
    const r4b = sheet.addRow([periodParts.join("   |   ")]);
    sheet.mergeCells(`A${r4b.number}:G${r4b.number}`);
    r4b.getCell(1).font = { italic: true, color: { argb: "FF555555" } };
  }
  const r5 = sheet.addRow([
    `Printed: ${new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}`,
  ]);
  sheet.mergeCells(`A${r5.number}:G${r5.number}`);
  // spacer
  sheet.addRow([]);
  // Column headers
  const hdrRow = sheet.addRow(["Date", "Type", "Container", "Destination", "Debit (Dr)", "Credit (Cr)", "Note"]);
  hdrRow.eachCell((cell) => {
    cell.fill = navyFill;
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.border = allBorders;
    cell.alignment = { horizontal: "center" };
  });
  // Opening balance row if non-zero (suppressed when date-filtered because B/F row replaces it)
  if (openingBalance > 0 && !dateFromXlsx) {
    const resolveLocaleEnGbOpening = () => [
      new Date().toLocaleDateString("en-GB"),
      "Opening Bal.",
      "Opening Balance",
      "",
      openingSide === "Dr" ? openingBalance : null,
      openingSide === "Cr" ? openingBalance : null,
    ];
    const obRow = sheet.addRow(resolveLocaleEnGbOpening());
    obRow.eachCell((cell) => {
      cell.fill = lightBlueFill;
      cell.border = allBorders;
    });
    obRow.getCell(5).numFmt = numFmt;
    obRow.getCell(6).numFmt = numFmt;
  }
  // Balance B/F row (when date-filtered and there's a prior balance)
  if (dateFromXlsx && Math.abs(bfRunningXlsx) > 0.005) {
    const bfAbsXlsx = Math.abs(bfRunningXlsx);
    const bfSideXlsx = bfRunningXlsx >= 0 ? "Dr" : "Cr";
    const resolveXlsxT0000Balance = () => [
      new Date(dateFromXlsx + "T00:00:00"),
      "Balance B/F",
      "Balance Brought Forward",
      "",
      bfSideXlsx === "Dr" ? bfAbsXlsx : null,
      bfSideXlsx === "Cr" ? bfAbsXlsx : null,
    ];
    const bfRow = sheet.addRow(resolveXlsxT0000Balance());
    bfRow.eachCell((cell) => {
      cell.fill = lightBlueFill;
      cell.font = { bold: true };
      cell.border = allBorders;
    });
    bfRow.getCell(1).numFmt = "dd/mm/yyyy";
    bfRow.getCell(5).numFmt = numFmt;
    bfRow.getCell(6).numFmt = numFmt;
    bfRow.getCell(5).alignment = { horizontal: "right" };
    bfRow.getCell(6).alignment = { horizontal: "right" };
  }

  // Data rows
  rows.forEach((row, idx: number) => {
    const dr = row.debit > 0 ? row.debit : null;
    const cr = row.credit > 0 ? row.credit : null;
    const dateVal = row.transactionDate ? new Date(row.transactionDate + "T00:00:00") : "";
    const dr2 = sheet.addRow([
      dateVal,
      txLabel(row.transactionType),
      row.description || "—",
      row.destination || "",
      dr,
      cr,
      row.rowNote || "",
    ]);
    dr2.eachCell((cell) => {
      cell.border = allBorders;
    });
    if (idx % 2 === 0) {
      dr2.eachCell((cell) => {
        cell.fill = greyFill;
      });
    }
    dr2.getCell(1).numFmt = "dd/mm/yyyy";
    dr2.getCell(5).numFmt = numFmt;
    dr2.getCell(6).numFmt = numFmt;
    dr2.getCell(5).alignment = { horizontal: "right" };
    dr2.getCell(6).alignment = { horizontal: "right" };
    dr2.getCell(7).alignment = { wrapText: true, vertical: "top" };
    if (row.rowNote) dr2.height = Math.max(18, Math.ceil(row.rowNote.length / 30) * 15);
  });

  // Totals row
  const totRow = sheet.addRow(["", "", "TOTAL", "", totalDr, totalCr, ""]);
  totRow.eachCell((cell) => {
    cell.fill = navyFill;
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.border = allBorders;
  });
  totRow.getCell(5).numFmt = numFmt;
  totRow.getCell(6).numFmt = numFmt;
  totRow.getCell(5).alignment = { horizontal: "right" };
  totRow.getCell(6).alignment = { horizontal: "right" };

  // Closing balance row
  const closingDr = closingBalanceSide === "Dr" ? closingBalance : null;
  const closingCr = closingBalanceSide === "Cr" ? closingBalance : null;
  const cbRow = sheet.addRow(["", "", "Closing Balance", "", closingDr, closingCr, ""]);
  cbRow.eachCell((cell) => {
    cell.fill = lightBlueFill;
    cell.font = { bold: true };
    cell.border = allBorders;
  });
  cbRow.getCell(5).numFmt = numFmt;
  cbRow.getCell(6).numFmt = numFmt;
  cbRow.getCell(5).alignment = { horizontal: "right" };
  cbRow.getCell(6).alignment = { horizontal: "right" };
  return { closingLedger, closingNotInLedger, numFmt, allBorders, workbook, sheet, hdrRow };
}

function statementPeriod(dateFromXlsx: string, dateToXlsx: string, destFilterXlsx: string) {
  const periodParts: string[] = [];
  if (dateFromXlsx || dateToXlsx) periodParts.push(`Period: ${dateFromXlsx || "Start"} to ${dateToXlsx || "End"}`);
  if (destFilterXlsx) periodParts.push(`Destination filter: ${destFilterXlsx.toUpperCase()}`);
  return periodParts;
}
