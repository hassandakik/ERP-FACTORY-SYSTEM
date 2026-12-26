// Extracted from ./statement-pdf.ts
import { containsArabic, createArabicLayout } from "../../../lib/pdfDocument";
import type { prepareCustomerStatementPdf } from "./prepareCustomerStatementPdf";

export function createStatementCellHeightMeasurer(
  {
    custHasArabicFont,
    doc,
  }: Pick<
    Extract<Awaited<ReturnType<typeof prepareCustomerStatementPdf>>, { done: false }>,
    "custHasArabicFont" | "doc"
  >,
  FS: 7.5
) {
  const arabicLayout = createArabicLayout(doc);
  // ── Helper: measure a cell's wrapped height ──
  const cellH = (text: string, w: number): number => {
    if (!text) return 0;
    doc.fontSize(FS);
    if (custHasArabicFont && containsArabic(text)) return arabicLayout(text, w, "right");
    doc.font("Helvetica");
    return doc.heightOfString(text, { width: w });
  };
  return { cellH };
}
