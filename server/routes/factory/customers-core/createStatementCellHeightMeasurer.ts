// Extracted from ./statement-pdf.ts
import type { prepareCustomerStatementPdf } from "./prepareCustomerStatementPdf";

export function createStatementCellHeightMeasurer(
  { doc }: Pick<Extract<Awaited<ReturnType<typeof prepareCustomerStatementPdf>>, { done: false }>, "doc">,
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
