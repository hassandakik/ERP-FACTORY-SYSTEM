// Extracted from ./statement-pdf.ts
import type { handleGetFactoryCustomersIdStatementExportPdfStep1 } from "./handleGetFactoryCustomersIdStatementExportPdfStep1";

export function handleGetFactoryCustomersIdStatementExportPdfStep5(
  {
    doc,
  }: Pick<
    Extract<Awaited<ReturnType<typeof handleGetFactoryCustomersIdStatementExportPdfStep1>>, { done: false }>,
    "doc"
  >,
  FS: 7.5
) {
  // ── Helper: measure a cell's wrapped height ──
  const cellH = (text: string, w: number): number => {
    if (!text) return 0;
    doc.font("Helvetica").fontSize(FS);
    return doc.heightOfString(text, { width: w });
  };
  return { cellH };
}
