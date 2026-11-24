// Extracted from ./generateStockPdf.ts
import type { computeStockPdfTotalsAndTitles } from "./computeStockPdfTotalsAndTitles";

export const X_RIGHT = 555;

export async function createStockPdfDocument(
  { COL_UOM_W, COL_NUM_W }: Pick<ReturnType<typeof computeStockPdfTotalsAndTitles>, "COL_UOM_W" | "COL_NUM_W">,
  includeCost: boolean
) {
  const X_UOM = X_RIGHT; // right edge of UOM
  const X_NUM = X_UOM - COL_UOM_W - 4; // right edge of qty number

  const COL_RATE_W = includeCost ? 80 : 0;
  const COL_VAL_W = includeCost ? 95 : 0;
  const X_VAL = includeCost ? X_NUM - COL_NUM_W - 8 : 0;
  const X_RATE = includeCost ? X_VAL - COL_VAL_W : 0;

  // ── PDFKit setup ─────────────────────────────────────────────────────────────
  const HEADER_BAR_H = 58; // height of the coloured top bar (covers top margin)
  const META_H = 20; // printed / page line below bar
  const COL_HDR_H = 22; // table column header row

  const PDFDocument = (await import("pdfkit")).default;
  const doc = new PDFDocument({ size: "A4", margin: 40, autoFirstPage: true });

  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const pdfReady = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  return { X_NUM, COL_RATE_W, COL_VAL_W, X_VAL, X_RATE, HEADER_BAR_H, META_H, COL_HDR_H, doc, pdfReady };
}
