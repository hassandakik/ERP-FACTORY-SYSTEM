// Extracted from ./statement-pdf.ts
import { handleGetFactoryCustomersIdStatementExportPdfStep4 } from "./handleGetFactoryCustomersIdStatementExportPdfStep4";
import { handleGetFactoryCustomersIdStatementExportPdfStep5 } from "./handleGetFactoryCustomersIdStatementExportPdfStep5";
import type { handleGetFactoryCustomersIdStatementExportPdfStep7 } from "./handleGetFactoryCustomersIdStatementExportPdfStep7";

export function handleGetFactoryCustomersIdStatementExportPdfStep8(
  {
    custHasArabicFont,
    custHasAr,
    doc,
    custShape,
  }: Pick<
    Extract<Awaited<ReturnType<typeof handleGetFactoryCustomersIdStatementExportPdfStep7>>, { done: false }>,
    "custHasArabicFont" | "custHasAr" | "doc" | "custShape"
  >,
  FS: 7.5
) {
  const step4Result = handleGetFactoryCustomersIdStatementExportPdfStep4(
    { custHasArabicFont, custHasAr, doc, custShape },
    FS
  );
  const { cellRender } = step4Result;

  const step5Result = handleGetFactoryCustomersIdStatementExportPdfStep5({ doc }, FS);
  const { cellH } = step5Result;
  return { cellRender, cellH };
}
