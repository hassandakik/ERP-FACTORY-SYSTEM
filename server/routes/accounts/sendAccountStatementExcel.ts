import { contentDisposition } from "../../lib/contentDisposition";
import { excelNumberFormat } from "@shared/universal-excel/numberFormats";
// Extracted from ./accountStatementRoutes.ts
import { styleUniversalFinancialWorkbook } from "@shared/universal-excel/financialWorkbookStyle";
import type { Response } from "express";
import { normalizeStatementDate } from "../../lib/accountStatementExportSafety";
import { presentAccountMigrationStatementRow } from "../../lib/accountMigrationStatementNarration";
import { summarizeExportCurrencyRows } from "../../services/accounting/exportCurrency";
import type { loadAccountStatementExportData } from "./loadAccountStatementExportData";

const CURRENCY_DETAIL_WIDTHS = [14, 18, 42, 18, 18, 18, 24, 24, 18, 22];

function formatCurrencyDetail(detail: import("exceljs").Row, currency: string | null | undefined, numFmt: string) {
  const nativeCurrency = currency?.trim().toUpperCase();
  const nativeFmt =
    nativeCurrency && /^[A-Z][A-Z0-9]{1,9}$/.test(nativeCurrency)
      ? excelNumberFormat("money", { currencyCode: nativeCurrency })
      : "#,##0.00";
  [5, 6, 7, 8].forEach((column) => {
    detail.getCell(column).numFmt = column <= 6 ? nativeFmt : numFmt;
    detail.getCell(column).alignment = { horizontal: "right" };
  });
}

export async function sendAccountStatementExcel(
  {
    enrichedRows,
    sheet,
    allBorders,
    greyFill,
    numFmt,
    totalDr,
    totalCr,
    navyFill,
    closingBalanceSide2,
    closingBalance2,
    lightBlueFill,
    workbook,
    txRows,
    accountName,
    hdr,
  }: Pick<
    Extract<Awaited<ReturnType<typeof loadAccountStatementExportData>>, { done: false }>,
    | "enrichedRows"
    | "sheet"
    | "allBorders"
    | "greyFill"
    | "numFmt"
    | "totalDr"
    | "totalCr"
    | "navyFill"
    | "closingBalanceSide2"
    | "closingBalance2"
    | "lightBlueFill"
    | "workbook"
    | "txRows"
    | "accountName"
    | "hdr"
  >,
  res: Response
) {
  enrichedRows.forEach((rawRow, idx: number) => {
    const row = presentAccountMigrationStatementRow(rawRow);
    const dr = row.dr > 0 ? row.dr : null;
    const cr = row.cr > 0 ? row.cr : null;
    const dateVal = normalizeStatementDate(row.voucherDate) ?? "";
    const particulars = row.narration || row.voucherDescription || row.voucherType || "—";
    const balAbs = Math.abs(row.runBal);
    const balSide = row.runBal >= 0 ? "Dr" : "Cr";
    const dataRow = sheet.addRow([dateVal, row.voucherNumber || "—", particulars, dr, cr, balAbs]);
    dataRow.eachCell((cell) => {
      cell.border = allBorders;
      cell.alignment = { vertical: "top" };
    });
    if (idx % 2 === 0) {
      dataRow.eachCell((cell) => {
        cell.fill = greyFill;
      });
    }
    if (dateVal instanceof Date) dataRow.getCell(1).numFmt = "dd/mm/yyyy";
    dataRow.getCell(3).alignment = { vertical: "top", wrapText: true };
    dataRow.getCell(4).numFmt = numFmt;
    dataRow.getCell(5).numFmt = numFmt;
    dataRow.getCell(6).numFmt = `${numFmt} "${balSide}"`;
    dataRow.getCell(4).alignment = { horizontal: "right", vertical: "top" };
    dataRow.getCell(5).alignment = { horizontal: "right", vertical: "top" };
    dataRow.getCell(6).alignment = { horizontal: "right", vertical: "top" };
  });

  const totRow = sheet.addRow(["", "", "TOTAL", totalDr, totalCr, ""]);
  totRow.eachCell((cell) => {
    cell.fill = navyFill;
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.border = allBorders;
  });
  totRow.getCell(4).numFmt = numFmt;
  totRow.getCell(5).numFmt = numFmt;
  totRow.getCell(4).alignment = { horizontal: "right" };
  totRow.getCell(5).alignment = { horizontal: "right" };

  const cbRow = sheet.addRow([
    "",
    "",
    "Closing Balance",
    closingBalanceSide2 === "Dr" ? closingBalance2 : null,
    closingBalanceSide2 === "Cr" ? closingBalance2 : null,
    closingBalance2,
  ]);
  cbRow.eachCell((cell) => {
    cell.fill = lightBlueFill;
    cell.font = { bold: true };
    cell.border = allBorders;
  });
  cbRow.getCell(4).numFmt = numFmt;
  cbRow.getCell(5).numFmt = numFmt;
  cbRow.getCell(6).numFmt = `${numFmt} "${closingBalanceSide2}"`;
  cbRow.getCell(4).alignment = { horizontal: "right" };
  cbRow.getCell(5).alignment = { horizontal: "right" };
  cbRow.getCell(6).alignment = { horizontal: "right" };

  // Keep the original transaction currency visible beside the historical
  // base ledger. Native values are intentionally grouped by currency and
  // are never folded into one mixed-currency total.
  const currencySheet = workbook.addWorksheet("Currency Detail");
  currencySheet.addRow(["Currency-safe export detail"]);
  currencySheet.addRow(["Historical base currency", "USD"]);
  currencySheet.addRow(["Rate convention", "TRANSACTION_PER_BASE"]);
  const currencySummary = summarizeExportCurrencyRows(txRows as unknown[]);
  currencySheet.addRow(["Totals provisional", currencySummary.totalsProvisional ? "YES" : "NO"]);
  currencySheet.addRow(["Unresolved legacy entries", currencySummary.unresolvedEntryCount]);
  currencySheet.addRow([]);
  const nativeHeaders = currencySheet.addRow([
    "Date",
    "Voucher No.",
    "Particulars",
    "Native Currency",
    "Native Debit",
    "Native Credit",
    "Historical Base Debit (USD)",
    "Historical Base Credit (USD)",
    "Historical Rate",
    "Status",
  ]);
  nativeHeaders.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = navyFill;
    cell.border = allBorders;
  });
  for (const rawRow of enrichedRows) {
    const row = presentAccountMigrationStatementRow(rawRow);
    const projected = row.projected;
    const resolveNarrationVoucherDescription = () => row.narration || row.voucherDescription || row.voucherType || "—";
    const detail = currencySheet.addRow([
      normalizeStatementDate(row.voucherDate) ?? "",
      row.voucherNumber || "—",
      resolveNarrationVoucherDescription(),
      projected.transactionCurrency || "UNRESOLVED",
      Number(projected.nativeDebit) || null,
      Number(projected.nativeCredit) || null,
      Number(projected.historicalBaseDebit) || null,
      Number(projected.historicalBaseCredit) || null,
      projected.historicalExchangeRate || "",
      projected.status,
    ]);
    detail.eachCell((cell) => {
      cell.border = allBorders;
      cell.alignment = { vertical: "top", wrapText: true };
    });
    formatCurrencyDetail(detail, projected.transactionCurrency, numFmt);
    if (projected.status === "UNRESOLVED_LEGACY") {
      detail.eachCell((cell) => {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFF3CD" } };
      });
    }
  }
  currencySheet.addRow([]);
  currencySheet.addRow(["Native debit by currency", JSON.stringify(currencySummary.nativeDebitByCurrency)]);
  currencySheet.addRow(["Native credit by currency", JSON.stringify(currencySummary.nativeCreditByCurrency)]);
  currencySheet
    .addRow(["Historical base debit total (USD)", Number(currencySummary.historicalBaseDebitTotal)])
    .getCell(2).numFmt = numFmt;
  currencySheet
    .addRow(["Historical base credit total (USD)", Number(currencySummary.historicalBaseCreditTotal)])
    .getCell(2).numFmt = numFmt;
  currencySheet.columns = CURRENCY_DETAIL_WIDTHS.map((width) => ({ width }));
  currencySheet.views = [{ state: "frozen", ySplit: 7 }];
  sheet.pageSetup.printArea = `A1:F${cbRow.number}`;
  sheet.headerFooter.oddFooter = "&LAccount Statement&CPage &P of &N&R&D";

  const safeAccName = accountName.replace(/[^\w\s.()-]/g, "_").replace(/\s+/g, "_");
  styleUniversalFinancialWorkbook(workbook, [
    { name: "Statement", headerRow: hdr.number },
    { name: "Currency Detail", headerRow: 7 },
  ]);
  const buf = Buffer.from(await workbook.xlsx.writeBuffer());
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", contentDisposition(`${safeAccName}_Statement.xlsx`));
  res.setHeader("Content-Length", String(buf.length));
  res.setHeader("Cache-Control", "no-store");
  res.end(buf);
}
