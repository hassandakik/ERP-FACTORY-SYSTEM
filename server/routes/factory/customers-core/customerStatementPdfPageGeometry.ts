// Extracted from ./statement-pdf.ts
import type { prepareCustomerStatementPdf } from "./prepareCustomerStatementPdf";

export function customerStatementPdfPageGeometry({
  doc,
}: Pick<Extract<Awaited<ReturnType<typeof prepareCustomerStatementPdf>>, { done: false }>, "doc">) {
  // ── Page geometry ──
  const PAGE_W = doc.page.width; // 595
  const MARGIN = 40;
  const CONTENT_W = PAGE_W - MARGIN * 2; // 515
  const SAFE_BOT = doc.page.height - 55; // leave 55 px at bottom

  // ── Column layout: Date | Type | Container | Particulars | Debit | Credit ──
  const colX = [40, 115, 185, 285, 380, 468] as const;
  return { PAGE_W, MARGIN, CONTENT_W, SAFE_BOT, colX };
}
