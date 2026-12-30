/**
 * Shared account statement PDF generator.
 * Used by both the "Export PDF" route and the WhatsApp auto-send feature.
 * Returns a Buffer so callers can either pipe it to a Response or send it to WhatsApp.
 *
 * Layout: 5 columns — DATE | PARTICULARS | DEBIT | CREDIT | BALANCE
 */

import { PDF } from "@shared/reportColors";
import { loadFileDates } from "./fileDates";
import { sumMoney } from "./money";
import { buildAccountStatementRows, type StatementPdfOptions } from "./buildAccountStatementRows";
export type { StatementPdfOptions } from "./buildAccountStatementRows";
import { loadAccountStatementCompanyInfo } from "./loadAccountStatementCompanyInfo";
import { renderAccountStatementPdf, statementPdfParticulars } from "./renderAccountStatementPdf";
export { StatementAccountNotFoundError } from "./accountStatementPdfGeneratorHelpers";

/**
 * The common shape of every source feeding the statement table: voucher-entry
 * statement rows, factory customer ledger entries, and customer-balance rows
 * mapped in this module. Amount columns are numeric-as-text; nullable text
 * columns fall back to "" at render time exactly as they did before.
 */
export interface StatementSourceEntry {
  voucherId: number;
  voucherNumber: string | null;
  voucherType: string | null;
  voucherDate: string | null;
  voucherDescription: string | null;
  narration: string | null;
  debitAmount: string | null;
  creditAmount: string | null;
}

export async function generateAccountStatementPdf(opts: StatementPdfOptions): Promise<Buffer> {
  const accountStatementRows = await buildAccountStatementRows(opts);
  const { isSupplier, companyId, openingBalance, t, rows, rowsWithBalance } = accountStatementRows;

  const accountStatementCompanyInfo = await loadAccountStatementCompanyInfo({ companyId });
  const { fmtAmt } = accountStatementCompanyInfo;
  const { fmtDate, doc, drawRow, bytes } = await renderAccountStatementPdf({
    ...accountStatementRows,
    ...accountStatementCompanyInfo,
    fileDates: await loadFileDates(opts.userId),
  });

  const fmtBalance = (amount: number) =>
    `${fmtAmt(amount)} ${amount >= 0 ? (isSupplier ? t.cr : t.dr) : isSupplier ? t.dr : t.cr}`;

  drawRow(["", t.openingBalance, "-", "-", fmtBalance(openingBalance)], { fill: PDF.brandSoft });
  for (const row of rowsWithBalance) {
    drawRow([
      fmtDate(row.voucherDate),
      statementPdfParticulars(row.narration || row.description || row.voucherType || ""),
      row.totalDebit > 0 ? fmtAmt(row.totalDebit) : "-",
      row.totalCredit > 0 ? fmtAmt(row.totalCredit) : "-",
      fmtBalance(row.runningBalance),
    ]);
  }

  const totD = sumMoney(rows.map((r) => r.totalDebit)).toNumber();
  const totC = sumMoney(rows.map((r) => r.totalCredit)).toNumber();
  const closingBal =
    rowsWithBalance.length > 0 ? rowsWithBalance[rowsWithBalance.length - 1].runningBalance : openingBalance;
  const summary = { fontSize: 8.5, height: 18 };
  drawRow(["", t.periodTotal, fmtAmt(totD), fmtAmt(totC), ""], {
    ...summary,
    fill: PDF.brandSoft,
    gap: 4,
    keepWithNext: 18,
  });
  drawRow(["", t.closingBalance, "", "", fmtBalance(closingBal)], {
    ...summary,
    fill: PDF.brand,
    color: PDF.white,
    bold: true,
  });

  doc.end();
  return bytes;
}
