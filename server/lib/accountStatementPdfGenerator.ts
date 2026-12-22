/**
 * Shared account statement PDF generator.
 * Used by both the "Export PDF" route and the WhatsApp auto-send feature.
 * Returns a Buffer so callers can either pipe it to a Response or send it to WhatsApp.
 *
 * Layout: 5 columns — DATE | PARTICULARS | DEBIT | CREDIT | BALANCE
 */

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
  const { startDate, isSupplier, companyId, endDate, isRTL, accountName, openingBalance, t, rows, rowsWithBalance } =
    accountStatementRows;

  const accountStatementCompanyInfo = await loadAccountStatementCompanyInfo({ companyId });
  const { companyName, logoUrl, fmtAmt } = accountStatementCompanyInfo;
  const accountStatementPdf = await renderAccountStatementPdf({
    startDate,
    endDate,
    t,
    isRTL,
    accountName,
    logoUrl,
    companyName,
  });
  const {
    fmtDate,
    hasArabicFont,
    doc,
    boldFont,
    normalFont,
    containsArabic,
    shapeText,
    LM,
    USABLE,
    colDefs,
    PAGE_H,
    MARGIN_BOTTOM,
    FONT_SIZE,
    HDR_H,
    MIN_ROW_H,
    chunks,
  } = accountStatementPdf;

  // ── Table header ──
  const drawTableHeader = (y: number) => {
    doc.rect(LM, y, USABLE, HDR_H).fill("#1F3864");
    doc.fillColor("#ffffff").font(boldFont).fontSize(FONT_SIZE);
    colDefs.forEach((col) => {
      doc.text(shapeText(col.label), col.x + 2, y + 4, { width: col.w - 4, align: col.align });
    });
    doc.fillColor("#000000").font(normalFont).fontSize(FONT_SIZE);
  };

  const tableStartY = doc.y + 4;
  drawTableHeader(tableStartY);
  let y = tableStartY + HDR_H;

  // ── Row helpers ──
  const calcRowH = (vals: string[]): number => {
    doc.font(normalFont).fontSize(FONT_SIZE);
    let maxH = MIN_ROW_H;
    colDefs.forEach((col, i) => {
      const v = vals[i];
      if (!v) return;
      const h = doc.heightOfString(v, { width: col.w - 4 }) + 6;
      if (h > maxH) maxH = h;
    });
    return maxH;
  };

  const drawDataRow = (vals: string[], rowH: number, bg?: string, bold?: boolean) => {
    if (bg) {
      doc.rect(LM, y, USABLE, rowH).fill(bg);
      doc.fillColor("#000000");
    }
    colDefs.forEach((col, i) => {
      const v = vals[i];
      if (v) {
        const cellHasAr = !isRTL && hasArabicFont && containsArabic(v);
        const cellFont = cellHasAr ? "Arabic" : bold ? boldFont : normalFont;
        const cellAlign = cellHasAr ? "right" : col.align;
        doc
          .font(cellFont)
          .fontSize(FONT_SIZE)
          .text(shapeText(v), col.x + 2, y + 3, { width: col.w - 4, align: cellAlign });
      }
    });
  };

  const checkPageBreak = (rowH: number) => {
    if (y + rowH > PAGE_H - MARGIN_BOTTOM) {
      doc.addPage();
      y = 36;
      drawTableHeader(y);
      y += HDR_H;
    }
  };

  // ── Opening balance row ──
  const obSideLabel = openingBalance >= 0 ? (isSupplier ? t.cr : t.dr) : isSupplier ? t.dr : t.cr;
  const obDisplay = `${fmtAmt(openingBalance)} ${obSideLabel}`;
  const obVals = isRTL ? [obDisplay, "-", "-", t.openingBalance, ""] : ["", t.openingBalance, "-", "-", obDisplay];
  const obRowH = calcRowH(obVals);
  checkPageBreak(obRowH);
  drawDataRow(obVals, obRowH, "#EFF3FB", false);
  y += obRowH;

  // ── Transaction rows ──
  rowsWithBalance.forEach((row, idx) => {
    const particulars = statementPdfParticulars(row.narration || row.description || row.voucherType || "");
    const debitStr = row.totalDebit > 0 ? fmtAmt(row.totalDebit) : "-";
    const creditStr = row.totalCredit > 0 ? fmtAmt(row.totalCredit) : "-";
    const bal = row.runningBalance;
    const balSide = bal >= 0 ? (isSupplier ? t.cr : t.dr) : isSupplier ? t.dr : t.cr;
    const balStr = `${fmtAmt(bal)} ${balSide}`;
    const txVals = isRTL
      ? [balStr, creditStr, debitStr, particulars, fmtDate(row.voucherDate)]
      : [fmtDate(row.voucherDate), particulars, debitStr, creditStr, balStr];
    const rowH = calcRowH(txVals);
    checkPageBreak(rowH);
    drawDataRow(txVals, rowH, idx % 2 === 1 ? "#F8F8F8" : undefined, false);
    y += rowH;
  });

  // ── Footer summary ──
  y += 4;
  if (y + 36 > PAGE_H - 20) {
    doc.addPage();
    y = 36;
  }

  const totD = sumMoney(rows.map((r) => r.totalDebit)).toNumber();
  const totC = sumMoney(rows.map((r) => r.totalCredit)).toNumber();
  const closingBal =
    rowsWithBalance.length > 0 ? rowsWithBalance[rowsWithBalance.length - 1].runningBalance : openingBalance;
  const closingSide = closingBal >= 0 ? (isSupplier ? t.cr : t.dr) : isSupplier ? t.dr : t.cr;

  const drawSummaryRow = (label: string, debit: string, credit: string, balance: string, navy: boolean) => {
    const bg = navy ? "#1F3864" : "#EFF3FB";
    const fg = navy ? "#ffffff" : "#000000";
    doc.rect(LM, y, USABLE, 17).fill(bg);
    doc
      .fillColor(fg)
      .font(navy ? boldFont : normalFont)
      .fontSize(FONT_SIZE + 0.5);
    // label in PARTICULARS column
    const partCol = colDefs.find(
      (c) => c.label === t.colParticulars || c.label === "PARTICULARS" || c.label === "LIBELLÉ" || c.label === "البيان"
    );
    if (partCol)
      doc.text(shapeText(label), partCol.x + 2, y + 4.5, { width: partCol.w - 4, align: isRTL ? "right" : "left" });
    // debit
    const drCol = colDefs.find(
      (c) => c.label === t.colDebit || c.label === "DEBIT" || c.label === "DÉBIT" || c.label === "مدين"
    );
    if (drCol && debit) doc.text(shapeText(debit), drCol.x + 2, y + 4.5, { width: drCol.w - 4, align: "right" });
    // credit
    const crCol = colDefs.find(
      (c) => c.label === t.colCredit || c.label === "CREDIT" || c.label === "CRÉDIT" || c.label === "دائن"
    );
    if (crCol && credit) doc.text(shapeText(credit), crCol.x + 2, y + 4.5, { width: crCol.w - 4, align: "right" });
    // balance
    const balCol = colDefs.find(
      (c) => c.label === t.colBalance || c.label === "BALANCE" || c.label === "SOLDE" || c.label === "الرصيد"
    );
    if (balCol && balance) doc.text(shapeText(balance), balCol.x + 2, y + 4.5, { width: balCol.w - 4, align: "right" });
    doc.fillColor("#000000");
  };

  drawSummaryRow(t.periodTotal, fmtAmt(totD), fmtAmt(totC), "", false);
  y += 18;
  drawSummaryRow(t.closingBalance, "", "", `${fmtAmt(closingBal)} ${closingSide}`, true);

  return new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    doc.end();
  });
}
