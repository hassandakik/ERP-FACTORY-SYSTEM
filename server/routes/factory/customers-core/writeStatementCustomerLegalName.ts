// Extracted from ./statement-pdf.ts
import { containsArabic, shapeArabic } from "../../../lib/pdfDocument";
import type { prepareCustomerStatementPdf } from "./prepareCustomerStatementPdf";

export function writeStatementCustomerLegalName({
  customer,
  custHasArabicFont,
  doc,
}: Pick<
  Extract<Awaited<ReturnType<typeof prepareCustomerStatementPdf>>, { done: false }>,
  "customer" | "custHasArabicFont" | "doc"
>) {
  const lnm = customer.legalName || "";
  if (custHasArabicFont && containsArabic(lnm)) {
    doc.font("Arabic").fontSize(9).text(shapeArabic(lnm));
  } else {
    doc.font("Helvetica-Bold").fontSize(9).text(lnm);
  }
}
