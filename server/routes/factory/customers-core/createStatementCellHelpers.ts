// Extracted from ./statement-pdf.ts
import { createStatementCellRenderer } from "./createStatementCellRenderer";
import { createStatementCellHeightMeasurer } from "./createStatementCellHeightMeasurer";
import type { startCustomerStatementPdf } from "./startCustomerStatementPdf";

export function createStatementCellHelpers(
  {
    custHasArabicFont,
    custHasAr,
    doc,
    custShape,
  }: Pick<
    Extract<Awaited<ReturnType<typeof startCustomerStatementPdf>>, { done: false }>,
    "custHasArabicFont" | "custHasAr" | "doc" | "custShape"
  >,
  FS: 7.5
) {
  const statementCellRenderer = createStatementCellRenderer({ custHasArabicFont, custHasAr, doc, custShape }, FS);
  const { cellRender } = statementCellRenderer;

  const statementCellHeightMeasurer = createStatementCellHeightMeasurer({ doc }, FS);
  const { cellH } = statementCellHeightMeasurer;
  return { cellRender, cellH };
}
