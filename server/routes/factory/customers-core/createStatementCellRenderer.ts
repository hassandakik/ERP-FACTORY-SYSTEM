// Extracted from ./statement-pdf.ts
import { containsArabic, createArabicLayout } from "../../../lib/pdfDocument";
import type { prepareCustomerStatementPdf } from "./prepareCustomerStatementPdf";

export function createStatementCellRenderer(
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
  // ── Helper: wrapping cell render with Arabic support ──
  const cellRender = (text: string, x: number, yPos: number, w: number, align: "left" | "right" = "left") => {
    if (!text) return;
    if (custHasArabicFont && containsArabic(text)) {
      doc.fontSize(FS);
      arabicLayout(text, w, "right", { x, y: yPos });
      return;
    }
    doc.font("Helvetica").fontSize(FS).text(text, x, yPos, { width: w, align, lineBreak: true });
  };
  return { cellRender };
}
