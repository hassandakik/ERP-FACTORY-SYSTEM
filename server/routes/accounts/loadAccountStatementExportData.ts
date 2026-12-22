// Extracted from ./accountStatementRoutes.ts
import { toArrayBuffer } from "../../lib/bufferCompatibility";
import type { Request, Response } from "express";
import { normalizeStatementDate } from "../../lib/accountStatementExportSafety";
import path from "path";
import fs from "fs";
import { accountStatementRoutesStep } from "./accountStatementRoutesStep";

export async function loadAccountStatementExportData(req: Request, res: Response) {
  const asr1 = await accountStatementRoutesStep({ req, res });
  if (asr1.done) return { done: true as const, value: asr1.value };
  const {
    sheet,
    workbook,
    company,
    accountName,
    accountType,
    openingBalance,
    openingBalanceSide,
    startDate,
    endDate,
    navyFill,
    allBorders,
    lightBlueFill,
    numFmt,
    bfExact,
    bfBalance,
    enrichedRows,
    greyFill,
    totalDr,
    totalCr,
    closingBalanceSide2,
    closingBalance2,
    txRows,
  } = asr1;

  sheet.columns = [
    { key: "date", width: 13 },
    { key: "voucher", width: 18 },
    { key: "particulars", width: 42 },
    { key: "dr", width: 16 },
    { key: "cr", width: 16 },
    { key: "balance", width: 18 },
  ];

  try {
    const logoPath = path.join(process.cwd(), "server", "hmd-logo.png");
    if (fs.existsSync(logoPath)) {
      const logoBuf = fs.readFileSync(logoPath);
      const logoId = workbook.addImage({ buffer: toArrayBuffer(logoBuf), extension: "jpeg" });
      const logoRow = sheet.addRow([]);
      logoRow.height = 80;
      sheet.addImage(logoId, { tl: { col: 2.5, row: 0 }, ext: { width: 260, height: 80 } });
      sheet.mergeCells("A1:F1");
    }
  } catch {
    // logo is optional
  }

  const rComp = sheet.addRow([company?.name || "Company"]);
  rComp.getCell(1).font = { bold: true, size: 14, color: { argb: "FF1F3864" } };
  sheet.mergeCells(`A${rComp.number}:F${rComp.number}`);

  const rTitle = sheet.addRow(["Account Statement"]);
  rTitle.getCell(1).font = { bold: true, size: 11 };
  sheet.mergeCells(`A${rTitle.number}:F${rTitle.number}`);

  const rAcct = sheet.addRow([
    `Account: ${accountName}   |   Type: ${accountType.charAt(0).toUpperCase() + accountType.substring(1)}`,
  ]);
  sheet.mergeCells(`A${rAcct.number}:F${rAcct.number}`);

  if (openingBalance !== 0) {
    const rOb = sheet.addRow([
      `Opening Balance: ${openingBalance.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${openingBalanceSide}`,
    ]);
    sheet.mergeCells(`A${rOb.number}:F${rOb.number}`);
  }
  if (startDate || endDate) {
    const resolvePeriodStartStartEnd = () => [`Period: ${startDate || "Start"} to ${endDate || "End"}`];
    const rPeriod = sheet.addRow(resolvePeriodStartStartEnd());
    rPeriod.getCell(1).font = { italic: true, color: { argb: "FF555555" } };
    sheet.mergeCells(`A${rPeriod.number}:F${rPeriod.number}`);
  }

  const rPrinted = sheet.addRow([
    `Printed: ${new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}`,
  ]);
  sheet.mergeCells(`A${rPrinted.number}:F${rPrinted.number}`);
  sheet.addRow([]);
  const hdr = sheet.addRow(["Date", "Voucher No.", "Particulars", "Debit (Dr)", "Credit (Cr)", "Balance"]);
  hdr.height = 22;
  hdr.eachCell((cell) => {
    cell.fill = navyFill;
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.border = allBorders;
    cell.alignment = { horizontal: "center", vertical: "middle" };
  });
  sheet.autoFilter = { from: { row: hdr.number, column: 1 }, to: { row: hdr.number, column: 6 } };
  sheet.views = [
    {
      state: "frozen",
      ySplit: hdr.number,
      topLeftCell: `A${hdr.number + 1}`,
      activeCell: `A${hdr.number + 1}`,
      showGridLines: false,
    },
  ];
  if (!startDate && openingBalance !== 0) {
    const resolveOpeningBalanceOpeningSide = () => [
      "",
      "—",
      "Opening Balance",
      openingBalanceSide === "Dr" ? openingBalance : null,
      openingBalanceSide === "Cr" ? openingBalance : null,
      openingBalance,
    ];
    const obRow = sheet.addRow(resolveOpeningBalanceOpeningSide());
    obRow.eachCell((cell) => {
      cell.fill = lightBlueFill;
      cell.border = allBorders;
      cell.alignment = { vertical: "middle" };
    });
    obRow.getCell(4).numFmt = numFmt;
    obRow.getCell(5).numFmt = numFmt;
    obRow.getCell(6).numFmt = `${numFmt} "${openingBalanceSide}"`;
    obRow.getCell(4).alignment = { horizontal: "right", vertical: "middle" };
    obRow.getCell(5).alignment = { horizontal: "right", vertical: "middle" };
    obRow.getCell(6).alignment = { horizontal: "right", vertical: "middle" };
  } else if (startDate && !bfExact.isZero()) {
    const bfAbs = Math.abs(bfBalance);
    const bfSide = bfBalance >= 0 ? "Dr" : "Cr";
    const resolveNormalizeStatementStartBalance = () => [
      normalizeStatementDate(startDate) ?? "",
      "—",
      "Balance Brought Forward",
      bfSide === "Dr" ? bfAbs : null,
      bfSide === "Cr" ? bfAbs : null,
      bfAbs,
    ];
    const bfRow = sheet.addRow(resolveNormalizeStatementStartBalance());
    bfRow.eachCell((cell) => {
      cell.fill = lightBlueFill;
      cell.font = { bold: true };
      cell.border = allBorders;
      cell.alignment = { vertical: "middle" };
    });
    bfRow.getCell(1).numFmt = "dd/mm/yyyy";
    bfRow.getCell(4).numFmt = numFmt;
    bfRow.getCell(5).numFmt = numFmt;
    bfRow.getCell(6).numFmt = `${numFmt} "${bfSide}"`;
    bfRow.getCell(4).alignment = { horizontal: "right", vertical: "middle" };
    bfRow.getCell(5).alignment = { horizontal: "right", vertical: "middle" };
    bfRow.getCell(6).alignment = { horizontal: "right", vertical: "middle" };
  }
  return {
    done: false as const,
    sheet,
    workbook,
    accountName,
    navyFill,
    allBorders,
    lightBlueFill,
    numFmt,
    enrichedRows,
    greyFill,
    totalDr,
    totalCr,
    closingBalanceSide2,
    closingBalance2,
    txRows,
    hdr,
  };
}
