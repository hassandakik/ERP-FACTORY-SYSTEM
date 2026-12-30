// Extracted from ./generateStockPdf.ts
import { createCompanyPdf } from "../services/companyPdf";
import { pdfBytes } from "../lib/pdfDocument";
import type { computeStockPdfTotalsAndTitles } from "./computeStockPdfTotalsAndTitles";

export const X_RIGHT = 555;

export async function createStockPdfDocument(
  { COL_UOM_W }: Pick<ReturnType<typeof computeStockPdfTotalsAndTitles>, "COL_UOM_W" | "COL_NUM_W">,
  includeCost: boolean,
  companyId: number
) {
  const COL_RATE_W = includeCost ? 80 : 0;
  const COL_VAL_W = includeCost ? 95 : 0;

  // Lay out the cost report from right to left: value, rate, quantity + UOM.
  // Keep the original quantity-only layout unchanged.
  const X_VAL = includeCost ? X_RIGHT - 4 : 0;
  const X_RATE = includeCost ? X_VAL - COL_VAL_W : 0;
  const X_UOM = includeCost ? X_RATE - COL_RATE_W - 4 : X_RIGHT;
  const X_NUM = X_UOM - COL_UOM_W - 4; // right edge of qty number

  // ── PDFKit setup ─────────────────────────────────────────────────────────────
  const HEADER_BAR_H = 58; // height of the coloured top bar (covers top margin)
  const META_H = 20; // printed / page line below bar
  const COL_HDR_H = 22; // table column header row

  const doc = await createCompanyPdf(companyId, { size: "A4", margin: 40, autoFirstPage: true });

  const pdfReady = pdfBytes(doc);
  return { X_NUM, COL_RATE_W, COL_VAL_W, X_VAL, X_RATE, HEADER_BAR_H, META_H, COL_HDR_H, doc, pdfReady };
}
