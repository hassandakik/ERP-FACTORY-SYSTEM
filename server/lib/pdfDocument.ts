import arabicReshaper from "arabic-reshaper";
import bidiFactory from "bidi-js";
import fs from "fs";
import path from "path";
import { COMPANY_LOGO_PATH } from "./companyLogo";
import { contentDisposition } from "./contentDisposition";

const ARABIC_FONT_PATH = path.join(process.cwd(), "server", "fonts", "Amiri-Regular.ttf");
const ARABIC_LETTERS = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;
const bidi = bidiFactory();

/** The finished file. Call it before writing to the document, then `doc.end()`, then await it. */
export function pdfBytes(doc: PDFKit.PDFDocument): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
}

/** The part of a response a streamed file needs. */
interface PdfResponse extends NodeJS.WritableStream {
  setHeader(name: string, value: number | string): unknown;
}

/** Sends the document as a download while it is being written. */
export function streamPdf(res: PdfResponse, doc: PDFKit.PDFDocument, fileName: string): void {
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", contentDisposition(fileName));
  doc.pipe(res);
}

/**
 * Draws the company logo in the middle of the page, at `y` or where the text has
 * reached. False when it cannot be read: a report is still made without it.
 */
export function drawCompanyLogo(doc: PDFKit.PDFDocument, { width = 220, y = doc.y } = {}): boolean {
  if (!fs.existsSync(COMPANY_LOGO_PATH)) return false;
  try {
    doc.image(COMPANY_LOGO_PATH, (doc.page.width - width) / 2, y, { width });
    return true;
  } catch {
    return false;
  }
}

/** Makes the "Arabic" font available to the document. False when the font file is missing. */
export function registerArabicFont(doc: PDFKit.PDFDocument): boolean {
  if (!fs.existsSync(ARABIC_FONT_PATH)) return false;
  doc.registerFont("Arabic", ARABIC_FONT_PATH);
  return true;
}

export function containsArabic(text: string): boolean {
  return ARABIC_LETTERS.test(text);
}

/** Joins Arabic letters and puts them in the order they are drawn. */
export function shapeArabic(text: string): string {
  if (!text) return text;
  try {
    const joined = arabicReshaper.convertArabic(text);
    return bidi.getReorderedString(joined, bidi.getEmbeddingLevels(joined, "rtl"));
  } catch {
    return text;
  }
}
