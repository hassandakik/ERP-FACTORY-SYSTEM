// Extracted from ./generateInvoicePdfBuildPdf.ts
import {
  CLR_ACCENT,
  CLR_BODY,
  CLR_BRAND,
  CLR_MUTED,
  CLR_ROW_ALT,
  CLR_SEP,
  CLR_WHITE,
  PAGE_H,
  cellText,
  fmtQty,
  fmtUSD,
  plColor,
  wrapText,
  type InvoiceData,
} from "./generateInvoicePdfWrapText";
import Decimal from "decimal.js";
import type { drawInvoicePdfHeader } from "./drawInvoicePdfHeader";
import type { resolveInvoicePdfLayout } from "./resolveInvoicePdfLayout";

function ledgerTotalUSD(d: InvoiceData, isZmwInvoice: boolean, totalAmt: number) {
  return isZmwInvoice && d.nativeZmwTotal != null && d.exchangeRate != null
    ? new Decimal(d.nativeZmwTotal).div(d.exchangeRate).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber()
    : totalAmt;
}

export function drawInvoicePdfItemRows(
  {
    y,
    doc,
    FONT_ROW,
    MAX_DESC_LINES,
    ROW_H,
    LINE_H_PT,
    PDFKIT_LINE_SAFETY,
    MARGIN_Y,
    MARGIN_X,
    USABLE_W,
  }: Pick<ReturnType<typeof drawInvoicePdfHeader>, "y"> &
    Pick<Awaited<ReturnType<typeof resolveInvoicePdfLayout>>,
      "doc" | "FONT_ROW" | "MAX_DESC_LINES" | "ROW_H" | "LINE_H_PT" | "PDFKIT_LINE_SAFETY" | "MARGIN_Y" | "MARGIN_X" | "USABLE_W"
    >,
  {
    drawTableHeader,
    d,
    COL_DESC_W,
    pageCount,
    innerDividers,
    X_DESC,
    X_QTY,
    COL_QTY_W,
    X_RATE,
    COL_RATE_W,
    X_AMT,
    COL_AMT_W,
    hideProfitCols,
    X_CFG,
    COL_CFG_W,
    X_PLB,
    COL_PLB_W,
    X_TPL,
    COL_TPL_W,
    isZmwInvoice,
  }: InvoiceRowLayout
) {
  y = drawTableHeader(y);

  // ── Item rows ─────────────────────────────────────────────────────────────────
  let totalQty = 0;
  let totalAmt = 0;
  let totalPL = 0;
  let rowIndex = 0;

  for (const item of d.items) {
    const amtUSD = item.quantity * item.rateUSD;
    const plBale = item.rateUSD - item.configuredPrice;
    const itemPL = plBale * item.quantity;

    totalQty += item.quantity;
    totalAmt += amtUSD;
    totalPL += itemPL;

    doc.font("Helvetica-Bold").fontSize(FONT_ROW);
    const descW = COL_DESC_W - 8;
    const descLines = wrapText(doc, item.stockItemName, descW, MAX_DESC_LINES);
    const dynH = rowHeight(ROW_H, descLines, LINE_H_PT, d);

    if (y + dynH + PDFKIT_LINE_SAFETY > PAGE_H - MARGIN_Y) {
      doc.addPage({ size: "A4" });
      pageCount++;
      y = MARGIN_Y;
      rowIndex = 0;
      y = drawTableHeader(y);
    }

    // Alternating row stripe
    const rowBg = rowBackground(rowIndex);
    doc.save();
    doc.rect(MARGIN_X, y, USABLE_W, dynH).fill(rowBg);
    doc
      .moveTo(MARGIN_X, y + dynH)
      .lineTo(MARGIN_X + USABLE_W, y + dynH)
      .strokeColor(CLR_SEP)
      .lineWidth(0.75)
      .stroke();
    doc.strokeColor(CLR_SEP).lineWidth(0.75);
    for (const x of innerDividers) {
      doc
        .moveTo(x, y)
        .lineTo(x, y + dynH)
        .stroke();
    }
    doc.restore();

    // Description (wrapped lines — max 1 in compact mode)
    doc.font("Helvetica-Bold").fontSize(FONT_ROW).fillColor(CLR_BRAND);
    for (let li = 0; li < descLines.length; li++) {
      doc.text(descLines[li], X_DESC + 4, y + 3 + li * LINE_H_PT, {
        width: descW,
        align: "left",
        lineBreak: false,
      });
    }

    const cy = y + Math.round((dynH - FONT_ROW) / 2);

    doc.font("Helvetica").fontSize(FONT_ROW).fillColor(CLR_BODY);
    doc.text(fmtQty(item.quantity), X_QTY + 1, cy, { width: COL_QTY_W - 2, align: "center", lineBreak: false });
    doc.text(fmtUSD(item.rateUSD), X_RATE + 1, cy, {
      width: COL_RATE_W - 2,
      align: "center",
      lineBreak: false,
    });
    doc.font("Helvetica-Bold").fontSize(FONT_ROW).fillColor(CLR_BODY);
    doc.text(fmtUSD(amtUSD), X_AMT + 1, cy, {
      width: COL_AMT_W - 2,
      align: "center",
      lineBreak: false,
    });

    if (!hideProfitCols) {
      doc.font("Helvetica").fontSize(FONT_ROW).fillColor(CLR_BODY);
      doc.text(fmtUSD(item.configuredPrice), X_CFG + 1, cy, {
        width: COL_CFG_W - 2,
        align: "center",
        lineBreak: false,
      });
      doc.font("Helvetica-Bold").fontSize(FONT_ROW);
      doc.fillColor(plColor(plBale));
      doc.text(fmtUSD(plBale), X_PLB + 1, cy, { width: COL_PLB_W - 2, align: "center", lineBreak: false });
      doc.fillColor(plColor(itemPL));
      doc.text(fmtUSD(itemPL), X_TPL + 1, cy, { width: COL_TPL_W - 2, align: "center", lineBreak: false });
    }

    y += dynH;
    rowIndex++;

    // Sync PDFKit's internal cursor to our manual tracker after every row.
    doc.y = y;
    doc.x = MARGIN_X;
  }

  // A Kwacha sale posts its USD value as the exact Kwacha taken ÷ the locked
  // rate; show that ledger figure rather than a sum of rounded USD lines.
  const { totH, paidH, totalUSD } = summaryDimensions(d, isZmwInvoice, totalAmt);
  const SUMMARY_MIN_H = totH + 6 + paidH + 6 + 22;
  if (y + SUMMARY_MIN_H + PDFKIT_LINE_SAFETY > PAGE_H - MARGIN_Y) {
    doc.addPage({ size: "A4" });
    pageCount++;
    y = MARGIN_Y;
  }

  doc.save();
  doc.rect(MARGIN_X, y, USABLE_W, totH).fill(CLR_ACCENT);
  doc.restore();

  doc
    .font("Helvetica-Bold")
    .fontSize(d.compactMode ? 7 : 8)
    .fillColor(CLR_WHITE);
  cellText(doc, "TOTAL", X_DESC, COL_DESC_W, y, totH, "left");
  cellText(doc, fmtQty(totalQty), X_QTY, COL_QTY_W, y, totH, "center");
  cellText(doc, fmtUSD(totalUSD), X_AMT, COL_AMT_W, y, totH, "center");
  if (!hideProfitCols) {
    const plSign = lineSign(totalPL);
    doc.fillColor(totalPL >= 0 ? CLR_WHITE : "#ffaaaa");
    cellText(doc, plSign + fmtUSD(Math.abs(totalPL)), X_TPL, COL_TPL_W, y, totH, "center");
  }
  y += totH + (d.compactMode ? 5 : 8);

  // ── TOTAL PAID block ──────────────────────────────────────────────────────────
  const paidStr = fmtUSD(totalUSD);
  doc.save();
  doc.rect(MARGIN_X, y, USABLE_W, paidH).fill(CLR_BRAND);
  const restoreDrawing = () => {
    doc.restore();

    doc
      .font("Helvetica")
      .fontSize(d.compactMode ? 7 : 8)
      .fillColor(CLR_MUTED);
    doc.text("TOTAL PAID", MARGIN_X + 10, y + (d.compactMode ? 6 : 8), {
      lineBreak: false,
    });

    doc
      .font("Helvetica-Bold")
      .fontSize(d.compactMode ? 11 : 14)
      .fillColor(CLR_WHITE);
    const paidW = doc.widthOfString(paidStr);
    doc.text(paidStr, MARGIN_X + USABLE_W - paidW - 10, y + (d.compactMode ? 7 : 9), { lineBreak: false });
  };
  restoreDrawing();

  y += paidH + (d.compactMode ? 5 : 8);

  // ── Note box ──────────────────────────────────────────────────────────────────
  if (d.description) {
    doc.font("Helvetica-Bold").fontSize(d.compactMode ? 6.5 : 7.5);
    const noteBodyH = doc.heightOfString(d.description, { width: USABLE_W - 16 });
    const noteH = Math.ceil(noteBodyH) + 14;
    if (y + noteH > PAGE_H - MARGIN_Y) {
      doc.addPage({ size: "A4" });
      pageCount++;
      y = MARGIN_Y;
    }
    doc.save();
    doc.rect(MARGIN_X, y, USABLE_W, noteH).fill("#fffbeb");
    doc.rect(MARGIN_X, y, USABLE_W, noteH).strokeColor("#fde68a").lineWidth(0.75).stroke();
    doc.restore();
    doc
      .font("Helvetica-Bold")
      .fontSize(d.compactMode ? 6.5 : 7.5)
      .fillColor("#92400e");
    doc.text("Note: ", MARGIN_X + 6, y + 5, { lineBreak: false });
    const noteX = MARGIN_X + 6 + doc.widthOfString("Note: ");
    doc
      .font("Helvetica")
      .fontSize(d.compactMode ? 6.5 : 7.5)
      .fillColor(CLR_BODY);
    doc.text(d.description, noteX, y + 5, {
      width: USABLE_W - 6 - doc.widthOfString("Note: "),
      lineBreak: false,
    });
    y += noteH + 8;
  }

  // ── Footer ────────────────────────────────────────────────────────────────────
  y += 4;
  doc.save();
  return { y, pageCount };
}

function summaryDimensions(d: InvoiceData, isZmwInvoice: boolean, totalAmt: number) {
  const totalUSD = ledgerTotalUSD(d, isZmwInvoice, totalAmt);

  // ── TOTAL + TOTAL PAID + footer — keep together on the same page ─────────────
  const totH = d.compactMode ? 14 : 18;
  const paidH = d.compactMode ? 24 : 32;
  return { totH, paidH, totalUSD };
}

function lineSign(totalPL: number) {
  return totalPL > 0 ? "+" : totalPL < 0 ? "-" : "";
}

function rowBackground(rowIndex: number) {
  return rowIndex % 2 === 1 ? CLR_ROW_ALT : CLR_WHITE;
}

function rowHeight(ROW_H: number, descLines: string[], LINE_H_PT: number, d: InvoiceData) {
  return Math.max(ROW_H, descLines.length * LINE_H_PT + (d.compactMode ? 4 : 6));
}

type InvoiceRowLayout = {
  drawTableHeader: (atY: number) => number;
  d: InvoiceData;
  COL_DESC_W: number;
  pageCount: number;
  innerDividers: number[];
  X_DESC: number;
  X_QTY: number;
  COL_QTY_W: number;
  X_RATE: number;
  COL_RATE_W: number;
  X_AMT: number;
  COL_AMT_W: number;
  hideProfitCols: boolean;
  X_CFG: number;
  COL_CFG_W: number;
  X_PLB: number;
  COL_PLB_W: number;
  X_TPL: number;
  COL_TPL_W: number;
  isZmwInvoice: boolean;
};
