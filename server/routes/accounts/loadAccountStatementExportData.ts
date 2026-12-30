// Extracted from ./accountStatementRoutes.ts
import { XL } from "@shared/reportColors";
import { addCompanyHeading } from "../../lib/excelSheet";
import { loadCompanyDocumentIdentity } from "../../services/companyDocumentIdentity";
import { loadFileDates } from "../../lib/fileDates";
import type { Request, Response } from "express";
import { normalizeStatementDate } from "../../lib/accountStatementExportSafety";
import { accountStatementRoutesStep } from "./accountStatementRoutesStep";

export async function loadAccountStatementExportData(req: Request, res: Response) {
  const asr1 = await accountStatementRoutesStep({ req, res });
  if (asr1.done) return { done: true as const, value: asr1.value };
  const {
    sheet,
    workbook,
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

  const identity = await loadCompanyDocumentIdentity(req.session.currentCompanyId as number);
  addCompanyHeading(workbook, sheet, identity, {
    columns: 6,
    logoColumn: 2.5,
    logoWidth: 260,
    logoHeight: 80,
    fontSize: 14,
  });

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
    rPeriod.getCell(1).font = { italic: true, color: { argb: XL.muted } };
    sheet.mergeCells(`A${rPeriod.number}:F${rPeriod.number}`);
  }

  const rPrinted = sheet.addRow([`Printed: ${(await loadFileDates(req.session.userId)).day(new Date())}`]);
  sheet.mergeCells(`A${rPrinted.number}:F${rPrinted.number}`);
  sheet.addRow([]);
  const hdr = sheet.addRow(["Date", "Voucher No.", "Particulars", "Debit (Dr)", "Credit (Cr)", "Balance"]);
  hdr.height = 22;
  hdr.eachCell((cell) => {
    cell.fill = navyFill;
    cell.font = { bold: true, color: { argb: XL.white } };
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
    appearance: identity.appearance,
  };
}
