// Extracted from ./generateInvoicePdfBuildPdf.ts
import {
  CMP_FONT_HDR,
  CMP_FONT_ROW,
  CMP_HEADER_BAR_H,
  CMP_LINE_H_PT,
  CMP_MARGIN_X,
  CMP_MARGIN_Y,
  CMP_MAX_LINES,
  CMP_ROW_H,
  CMP_SAFETY,
  CMP_THR_H,
  CMP_USABLE_W,
  STD_FONT_HDR,
  STD_FONT_ROW,
  STD_HEADER_BAR_H,
  STD_LINE_H_PT,
  STD_MARGIN_X,
  STD_MARGIN_Y,
  STD_MAX_LINES,
  STD_ROW_H,
  STD_SAFETY,
  STD_THR_H,
  STD_USABLE_W,
  type InvoiceData,
} from "./generateInvoicePdfWrapText";

export async function resolveInvoicePdfLayout(d: InvoiceData) {
  const PDFDocument = (await import("pdfkit")).default;

  // ── Resolve geometry constants based on mode ────────────────────────────────
  const MARGIN_X = d.compactMode ? CMP_MARGIN_X : STD_MARGIN_X;
  const MARGIN_Y = d.compactMode ? CMP_MARGIN_Y : STD_MARGIN_Y;
  const USABLE_W = d.compactMode ? CMP_USABLE_W : STD_USABLE_W;
  const HEADER_BAR_H = d.compactMode ? CMP_HEADER_BAR_H : STD_HEADER_BAR_H;
  const LINE_H_PT = d.compactMode ? CMP_LINE_H_PT : STD_LINE_H_PT;
  const MAX_DESC_LINES = d.compactMode ? CMP_MAX_LINES : STD_MAX_LINES;
  const PDFKIT_LINE_SAFETY = d.compactMode ? CMP_SAFETY : STD_SAFETY;
  const THR_H = d.compactMode ? CMP_THR_H : STD_THR_H;
  const ROW_H = d.compactMode ? CMP_ROW_H : STD_ROW_H;
  const FONT_ROW = d.compactMode ? CMP_FONT_ROW : STD_FONT_ROW;
  const FONT_HDR = d.compactMode ? CMP_FONT_HDR : STD_FONT_HDR;

  const doc = new PDFDocument({ margin: 0, size: "A4", autoFirstPage: true });

  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const pdfReady = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  return {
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
  };
}
