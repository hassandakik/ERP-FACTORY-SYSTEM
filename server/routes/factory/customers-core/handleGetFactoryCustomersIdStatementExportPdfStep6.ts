// Extracted from ./statement-pdf.ts
import type { handleGetFactoryCustomersIdStatementExportPdfStep1 } from "./handleGetFactoryCustomersIdStatementExportPdfStep1";

export function handleGetFactoryCustomersIdStatementExportPdfStep6({
  customer,
  custHasArabicFont,
  custHasAr,
  doc,
  custShape,
}: Pick<
  Extract<Awaited<ReturnType<typeof handleGetFactoryCustomersIdStatementExportPdfStep1>>, { done: false }>,
  "customer" | "custHasArabicFont" | "custHasAr" | "doc" | "custShape"
>) {
  const lnm = customer.legalName || "";
  if (custHasArabicFont && custHasAr(lnm)) {
    doc.font("Arabic").fontSize(9).text(custShape(lnm));
  } else {
    doc.font("Helvetica-Bold").fontSize(9).text(lnm);
  }
}
