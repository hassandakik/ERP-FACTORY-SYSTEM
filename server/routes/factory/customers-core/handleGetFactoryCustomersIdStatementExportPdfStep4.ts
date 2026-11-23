// Extracted from ./statement-pdf.ts
import type { handleGetFactoryCustomersIdStatementExportPdfStep1 } from "./handleGetFactoryCustomersIdStatementExportPdfStep1";

export function handleGetFactoryCustomersIdStatementExportPdfStep4(
  {
    custHasArabicFont,
    custHasAr,
    doc,
    custShape,
  }: Pick<
    Extract<Awaited<ReturnType<typeof handleGetFactoryCustomersIdStatementExportPdfStep1>>, { done: false }>,
    "custHasArabicFont" | "custHasAr" | "doc" | "custShape"
  >,
  FS: 7.5
) {
  // ── Helper: wrapping cell render with Arabic support ──
  const cellRender = (text: string, x: number, yPos: number, w: number, align: "left" | "right" = "left") => {
    if (!text) return;
    const ar = custHasArabicFont && custHasAr(text);
    doc
      .font(ar ? "Arabic" : "Helvetica")
      .fontSize(FS)
      .text(ar ? custShape(text) : text, x, yPos, { width: w, align: ar ? "right" : align, lineBreak: true });
  };
  return { cellRender };
}
