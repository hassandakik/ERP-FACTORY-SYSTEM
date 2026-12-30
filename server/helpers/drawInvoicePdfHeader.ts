// Extracted from ./generateInvoicePdfBuildPdf.ts
import { PDF } from "@shared/reportColors";
import { CLR_BODY, CLR_BRAND, CLR_MUTED, CLR_WHITE, PAGE_W, type InvoiceData } from "./generateInvoicePdfWrapText";
import type { resolveInvoicePdfLayout } from "./resolveInvoicePdfLayout";

export function drawInvoicePdfHeader(
  {
    doc,
    HEADER_BAR_H,
    MARGIN_X,
    USABLE_W,
  }: Pick<Awaited<ReturnType<typeof resolveInvoicePdfLayout>>, "doc" | "HEADER_BAR_H" | "MARGIN_X" | "USABLE_W">,
  d: InvoiceData,
  isMali: boolean,
  isZmwInvoice: boolean
) {
  // ── Branded header bar ────────────────────────────────────────────────────────
  doc.save();
  doc.rect(0, 0, PAGE_W, HEADER_BAR_H).fill(CLR_BRAND);
  doc.restore();

  const { titleFontSize, subFontSize, metaFontSize } = headerFonts(d);
  const { titleY, companyY, dateY } = headerPositions(d);
  const userY = d.compactMode ? 18 : 35;

  doc.font("Helvetica-Bold").fontSize(titleFontSize).fillColor(CLR_WHITE);
  doc.text("POS INVOICE", MARGIN_X, titleY, { width: USABLE_W, align: "center", lineBreak: false });

  doc.font("Helvetica").fontSize(subFontSize).fillColor(CLR_MUTED);
  doc.text(d.companyName, MARGIN_X, companyY, { width: USABLE_W * 0.55, align: "center", lineBreak: false });

  doc.font("Helvetica").fontSize(metaFontSize).fillColor(CLR_MUTED);
  doc.text(`Date: ${d.voucherDate}`, MARGIN_X, dateY, { width: USABLE_W - 2, align: "right", lineBreak: false });

  doc.font("Helvetica").fontSize(metaFontSize).fillColor(CLR_MUTED);
  doc.text(`User: ${d.userName}`, MARGIN_X, userY, { width: USABLE_W - 2, align: "right", lineBreak: false });

  let y = HEADER_BAR_H + (d.compactMode ? 4 : 6);

  // ── Voucher's locked exchange rate; never use current rate for old sales. ──
  if ((isMali || isZmwInvoice) && d.exchangeRate) {
    const rateH = d.compactMode ? 14 : 18;
    doc.save();
    doc.rect(MARGIN_X, y, USABLE_W, rateH).fill(PDF.warningSoft);
    doc.rect(MARGIN_X, y, USABLE_W, rateH).strokeColor(PDF.warningSoft).lineWidth(0.75).stroke();
    doc.restore();
    doc
      .font("Helvetica-Bold")
      .fontSize(d.compactMode ? 7 : 8)
      .fillColor(PDF.warning);
    const shownRate = isZmwInvoice
      ? d.exchangeRate.toLocaleString("en-US", { maximumFractionDigits: 6 })
      : Math.round(d.exchangeRate).toLocaleString("en-US");
    const rateStr = `Sale Rate: $1 = ${shownRate} ${isZmwInvoice ? "ZMW" : "CFA"}`;
    doc.text(rateStr, MARGIN_X, y + (d.compactMode ? 3 : 5), { width: USABLE_W, align: "center", lineBreak: false });
    y += rateH + (d.compactMode ? 3 : 5);
  }

  // ── Credit sale customer box ──────────────────────────────────────────────────
  if (d.isCreditSale && d.customerName) {
    const boxH = d.compactMode ? 20 : 28;
    doc.save();
    doc.rect(MARGIN_X, y, USABLE_W, boxH).fill(PDF.panel);
    doc.rect(MARGIN_X, y, USABLE_W, boxH).strokeColor(PDF.brandTint).lineWidth(0.75).stroke();
    doc.restore();
    doc
      .font("Helvetica-Bold")
      .fontSize(d.compactMode ? 6.5 : 7.5)
      .fillColor(PDF.brand);
    doc.text("CREDIT SALE", MARGIN_X + 6, y + (d.compactMode ? 3 : 5), { lineBreak: false });
    doc
      .font("Helvetica")
      .fontSize(d.compactMode ? 6.5 : 7.5)
      .fillColor(CLR_BODY);
    doc.text(`Customer: ${d.customerName}`, MARGIN_X + 6, y + (d.compactMode ? 11 : 16), { lineBreak: false });
    y += boxH + (d.compactMode ? 3 : 5);
  }
  return { y };
}

function headerFonts(d: InvoiceData) {
  const titleFontSize = d.compactMode ? 12 : 15;
  const metaFontSize = d.compactMode ? 7 : 8;
  const subFontSize = d.compactMode ? 7 : 8.5;
  return { titleFontSize, subFontSize, metaFontSize };
}

function headerPositions(d: InvoiceData) {
  const titleY = d.compactMode ? 7 : 10;
  const companyY = d.compactMode ? 21 : 29;
  const dateY = d.compactMode ? 9 : 23;
  return { titleY, companyY, dateY };
}
