// Extracted from ./statement-pdf.ts
import { createStatementCellRenderer } from "./createStatementCellRenderer";
import { createStatementCellHeightMeasurer } from "./createStatementCellHeightMeasurer";
import type { startCustomerStatementPdf } from "./startCustomerStatementPdf";

export function createStatementCellHelpers(
  {
    custHasArabicFont,
    doc,
  }: Pick<Extract<Awaited<ReturnType<typeof startCustomerStatementPdf>>, { done: false }>, "custHasArabicFont" | "doc">,
  FS: 7.5
) {
  const statementCellRenderer = createStatementCellRenderer({ custHasArabicFont, doc }, FS);
  const { cellRender } = statementCellRenderer;

  const statementCellHeightMeasurer = createStatementCellHeightMeasurer({ custHasArabicFont, doc }, FS);
  const { cellH } = statementCellHeightMeasurer;
  return { cellRender, cellH };
}
