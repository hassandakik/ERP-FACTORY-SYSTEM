// Extracted from ./statement-pdf.ts
import { PDF } from "@shared/reportColors";
import { containsArabic, createArabicLayout } from "../../../lib/pdfDocument";
import type { statementPdfStep } from "./statementPdfStep";

export function writeStatementCustomerLegalName({
  customer,
  custHasArabicFont,
  doc,
  x,
  y,
  width,
}: Pick<
  Extract<Awaited<ReturnType<typeof statementPdfStep>>, { done: false }>,
  "customer" | "custHasArabicFont" | "doc"
> & { x: number; y: number; width: number }) {
  const label = "Customer:  ";
  const lnm = customer.legalName || "";
  doc.fillColor(PDF.ink).font("Helvetica").fontSize(9);
  if (custHasArabicFont && containsArabic(lnm)) {
    const labelWidth = doc.widthOfString(label);
    doc.text(label, x, y, { lineBreak: false });
    createArabicLayout(doc)(lnm, width - labelWidth, "left", { x: x + labelWidth, y });
  } else {
    doc.text(label, x, y, { continued: true });
    doc.font("Helvetica-Bold").fontSize(9).text(lnm);
  }
}
