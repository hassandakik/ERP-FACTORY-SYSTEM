/**
 * Starts a PDF that carries one company's own name, logo and accent colour.
 * Everything drawn on it afterwards uses the shared `PDF` colours and headings.
 */
import PDFDocument from "pdfkit";
import { applyPdfDesign } from "../lib/pdfDocument";
import { documentIdentityOrDefault } from "./companyDocumentIdentity";

/** Without a company, or for several of them, the document uses the standard design. A4 unless told otherwise. */
export async function createCompanyPdf(
  company: number | readonly number[] | null | undefined,
  { landscape, ...options }: PDFKit.PDFDocumentOptions & { landscape?: boolean }
): Promise<PDFKit.PDFDocument> {
  const companyId = typeof company === "object" && company?.length === 1 ? company[0] : company;
  const identity = await documentIdentityOrDefault(companyId);
  return applyPdfDesign(
    new PDFDocument({ size: "A4", layout: landscape ? "landscape" : "portrait", ...options }),
    identity
  );
}
