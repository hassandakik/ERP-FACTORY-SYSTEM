// Extracted from ./generateInvoicePdf.ts to keep that module under the source-size cap.
import { CLR_ACCENT, CLR_BRAND, CLR_WHITE, cellText, type InvoiceData } from "./generateInvoicePdfWrapText";
import { resolveInvoicePdfLayout } from "./resolveInvoicePdfLayout";
import { drawInvoicePdfHeader } from "./drawInvoicePdfHeader";
import { drawInvoicePdfItemRows } from "./drawInvoicePdfItemRows";

// ── PDF renderer ──────────────────────────────────────────────────────────────
export async function buildPdf(d: InvoiceData): Promise<{ buffer: Buffer; pageCount: number }> {
  const invoicePdfLayout = await resolveInvoicePdfLayout(d);
  const {
    MARGIN_X,
    MARGIN_Y,
    USABLE_W,
    HEADER_BAR_H,
    LINE_H_PT,
    MAX_DESC_LINES,
    PDFKIT_LINE_SAFETY,
    THR_H,
    ROW_H,
    FONT_ROW,
    FONT_HDR,
    doc,
    pdfReady,
  } = invoicePdfLayout;

  let pageCount = 1; // autoFirstPage adds page 1

  const isMali = d.companyName.toLowerCase().includes("mali");
  const isZmwInvoice =
    d.currency === "ZMW" && d.exchangeRate !== null && Number.isFinite(d.exchangeRate) && d.exchangeRate > 0;
  // The sent invoice is always a USD report, even when the sale was taken in
  // Kwacha: only the locked sale rate banner mentions the local currency.

  // Auto-hide profit columns when no item has a configured price set
  const hasConfiguredPrice = d.items.some((item) => item.configuredPrice > 0);
  const hideProfitCols = d.hideProfitCols || !hasConfiguredPrice;

  // ── Column geometry ──────────────────────────────────────────────────────────
  let COL_DESC_W: number, COL_QTY_W: number, COL_RATE_W: number, COL_AMT_W: number;
  let COL_CFG_W: number, COL_PLB_W: number, COL_TPL_W: number;
  let X_DESC: number, X_QTY: number, X_RATE: number, X_AMT: number;
  let X_CFG: number, X_PLB: number, X_TPL: number;
  let innerDividers: number[];

  if (hideProfitCols) {
    // 4-column compact layout — description gets the most room
    const descPct = d.compactMode ? 0.5 : 0.42;
    const qtyPct = d.compactMode ? 0.08 : 0.08;
    const ratePct = d.compactMode ? 0.18 : 0.18;
    COL_DESC_W = Math.round(USABLE_W * descPct);
    COL_QTY_W = Math.round(USABLE_W * qtyPct);
    COL_RATE_W = Math.round(USABLE_W * ratePct);
    COL_AMT_W = USABLE_W - COL_DESC_W - COL_QTY_W - COL_RATE_W;
    COL_CFG_W = COL_PLB_W = COL_TPL_W = 0;
    X_DESC = MARGIN_X;
    X_QTY = X_DESC + COL_DESC_W;
    X_RATE = X_QTY + COL_QTY_W;
    X_AMT = X_RATE + COL_RATE_W;
    X_CFG = X_PLB = X_TPL = X_AMT;
    innerDividers = [X_QTY, X_RATE, X_AMT];
  } else {
    // 7-column full layout
    COL_DESC_W = Math.round(USABLE_W * 0.34);
    COL_QTY_W = Math.round(USABLE_W * 0.07);
    COL_RATE_W = Math.round(USABLE_W * 0.1);
    COL_AMT_W = Math.round(USABLE_W * 0.11);
    COL_CFG_W = Math.round(USABLE_W * 0.11);
    COL_PLB_W = Math.round(USABLE_W * 0.13);
    COL_TPL_W = USABLE_W - COL_DESC_W - COL_QTY_W - COL_RATE_W - COL_AMT_W - COL_CFG_W - COL_PLB_W;
    X_DESC = MARGIN_X;
    X_QTY = X_DESC + COL_DESC_W;
    X_RATE = X_QTY + COL_QTY_W;
    X_AMT = X_RATE + COL_RATE_W;
    X_CFG = X_AMT + COL_AMT_W;
    X_PLB = X_CFG + COL_CFG_W;
    X_TPL = X_PLB + COL_PLB_W;
    innerDividers = [X_QTY, X_RATE, X_AMT, X_CFG, X_PLB, X_TPL];
  }

  const invoicePdfHeader = drawInvoicePdfHeader({ doc, HEADER_BAR_H, MARGIN_X, USABLE_W }, d, isMali, isZmwInvoice);
  let { y } = invoicePdfHeader;

  // ── Table column header ───────────────────────────────────────────────────────
  function drawTableHeader(atY: number): number {
    doc.save();
    doc.rect(MARGIN_X, atY, USABLE_W, THR_H).fill(CLR_BRAND);
    doc.restore();

    doc.save();
    doc.strokeColor("rgba(255,255,255,0.15)").lineWidth(0.5);
    for (const x of innerDividers) {
      doc
        .moveTo(x, atY)
        .lineTo(x, atY + THR_H)
        .stroke();
    }
    doc.restore();

    doc.font("Helvetica-Bold").fontSize(FONT_HDR).fillColor(CLR_WHITE);
    cellText(doc, "DESCRIPTION", X_DESC, COL_DESC_W, atY, THR_H, "left");
    cellText(doc, "QTY", X_QTY, COL_QTY_W, atY, THR_H, "center");
    cellText(doc, "RATE", X_RATE, COL_RATE_W, atY, THR_H, "center");
    cellText(doc, "AMT", X_AMT, COL_AMT_W, atY, THR_H, "center");
    if (!hideProfitCols) {
      cellText(doc, "CONFIG", X_CFG, COL_CFG_W, atY, THR_H, "center");
      cellText(doc, "P/L BALE", X_PLB, COL_PLB_W, atY, THR_H, "center");
      cellText(doc, "TOTAL P/L", X_TPL, COL_TPL_W, atY, THR_H, "center");
    }
    return atY + THR_H;
  }

  const invoicePdfItemRows = drawInvoicePdfItemRows(
    { y, doc, FONT_ROW, MAX_DESC_LINES, ROW_H, LINE_H_PT, PDFKIT_LINE_SAFETY, MARGIN_Y, MARGIN_X, USABLE_W },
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
    isZmwInvoice
  );
  y = invoicePdfItemRows.y;
  pageCount = invoicePdfItemRows.pageCount;
  doc
    .moveTo(MARGIN_X, y)
    .lineTo(MARGIN_X + USABLE_W, y)
    .strokeColor(CLR_ACCENT)
    .lineWidth(1.5)
    .stroke();
  doc.restore();
  y += 6;
  doc
    .font("Helvetica-Bold")
    .fontSize(d.compactMode ? 7 : 8)
    .fillColor(CLR_ACCENT);
  doc.text("Thank you for your business!", MARGIN_X, y, { width: USABLE_W, align: "center", lineBreak: false });

  doc.end();
  const buffer = await pdfReady;
  return { buffer, pageCount };
}
