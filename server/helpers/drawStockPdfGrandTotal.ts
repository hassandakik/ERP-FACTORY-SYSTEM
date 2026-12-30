// Extracted from ./generateStockPdf.ts
import { pdfCompanyName } from "../lib/pdfDocument";
import { PDF } from "@shared/reportColors";
import type { createStockPdfDocument } from "./createStockPdfDocument";
import type { computeStockPdfTotalsAndTitles } from "./computeStockPdfTotalsAndTitles";
import { X_RIGHT } from "./createStockPdfDocument";

// ── Geometry ──────────────────────────────────────────────────────────────────
export const X_LEFT = 40;

export const CONTENT_W = X_RIGHT - X_LEFT; // 515 pt

const CLR_ACCENT = PDF.success;

export const CLR_WHITE = PDF.white;

// ── Helpers ───────────────────────────────────────────────────────────────────
export function fmtQty(n: number): string {
  return (n < 0 ? "-" : "") + Math.floor(Math.abs(n)).toLocaleString("en-US");
}

export function fmtAmt(n: number): string {
  return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function drawStockPdfGrandTotal(
  {
    doc,
    X_NUM,
    X_VAL,
    COL_VAL_W,
    grandTotalQty,
    COL_NUM_W,
    uomFirst,
    COL_UOM_W,
    grandTotalValue,
  }: Pick<Awaited<ReturnType<typeof createStockPdfDocument>>, "doc" | "X_NUM" | "X_VAL" | "COL_VAL_W"> &
    Pick<
      ReturnType<typeof computeStockPdfTotalsAndTitles>,
      "grandTotalQty" | "COL_NUM_W" | "uomFirst" | "COL_UOM_W" | "grandTotalValue"
    >,
  ensureSpace: (need: number) => void,
  includeCost: boolean,
  pageBottom: () => number
) {
  // ── Grand Total row ───────────────────────────────────────────────────────────
  ensureSpace(24);
  doc.y += 3;
  const tY = doc.y;
  const tH = 22;

  doc.save();
  doc.rect(X_LEFT, tY, CONTENT_W, tH).fill(CLR_ACCENT);
  doc.restore();

  doc.font("Helvetica-Bold").fontSize(10).fillColor(CLR_WHITE);
  doc.text("GRAND TOTAL", X_LEFT + 8, tY + 6, { lineBreak: false });

  // Total qty number
  doc.text(fmtQty(grandTotalQty), X_NUM - COL_NUM_W, tY + 6, { width: COL_NUM_W, align: "right", lineBreak: false });

  // Total UOM — slightly muted white
  doc.font("Helvetica").fontSize(8).fillColor("rgba(255,255,255,0.75)");
  doc.text(uomFirst, X_NUM + 4, tY + 8, { width: COL_UOM_W, lineBreak: false });

  if (includeCost) {
    doc.font("Helvetica-Bold").fontSize(10).fillColor(CLR_WHITE);
    doc.text(fmtAmt(grandTotalValue), X_VAL - COL_VAL_W, tY + 6, {
      width: COL_VAL_W,
      align: "right",
      lineBreak: false,
    });
  }

  // ── Footer on last page ───────────────────────────────────────────────────────
  const footerY = pageBottom() - 14;
  doc.font("Helvetica").fontSize(7).fillColor(PDF.line);
  doc.text(`${pdfCompanyName(doc) || "Dakzo Systems"} · Confidential`, X_LEFT, footerY, {
    width: CONTENT_W,
    align: "center",
    lineBreak: false,
  });

  doc.end();
}
