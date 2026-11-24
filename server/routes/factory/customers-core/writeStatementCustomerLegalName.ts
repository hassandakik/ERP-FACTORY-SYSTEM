// Extracted from ./statement-pdf.ts
import type { prepareCustomerStatementPdf } from "./prepareCustomerStatementPdf";

export function writeStatementCustomerLegalName({
  customer,
  custHasArabicFont,
  custHasAr,
  doc,
  custShape,
}: Pick<
  Extract<Awaited<ReturnType<typeof prepareCustomerStatementPdf>>, { done: false }>,
  "customer" | "custHasArabicFont" | "custHasAr" | "doc" | "custShape"
>) {
  const lnm = customer.legalName || "";
  if (custHasArabicFont && custHasAr(lnm)) {
    doc.font("Arabic").fontSize(9).text(custShape(lnm));
  } else {
    doc.font("Helvetica-Bold").fontSize(9).text(lnm);
  }
}
