import bidiFactory from "bidi-js";
import fs from "fs";
import path from "path";
import PDFDocument from "pdfkit";
import { PDF, printedBrandColors } from "@shared/reportColors";
import { COMPANY_LOGO_PATH } from "./companyLogo";
import { contentDisposition } from "./contentDisposition";

const ARABIC_FONT_PATH = path.join(process.cwd(), "server", "fonts", "Amiri-Regular.ttf");
/** Where the drawn part of the logo ends, as a share of its width. */
const LOGO_TEXT_START = 0.48;
const ARABIC_LETTERS = /\p{Script=Arabic}/u;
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

/** Whose document it is: the name it prints, and the company's saved design. */
export interface PdfDesign {
  heading: string;
  appearance: { accentColor: string; logoDataUrl: string | null };
}

const designs = new WeakMap<PDFKit.PDFDocument, PdfDesign>();

/**
 * Gives the document a company's name and logo, and draws every brand colour of
 * `PDF` in the company's accent colour. Colours with a meaning stay as they are.
 */
export function applyPdfDesign(doc: PDFKit.PDFDocument, design: PdfDesign): PDFKit.PDFDocument {
  designs.set(doc, design);
  const colors = printedBrandColors(design.appearance.accentColor);
  if (colors.size === 0) return doc;
  const inCompanyColor = (color: PDFKit.Mixins.ColorValue) =>
    typeof color === "string" ? (colors.get(color) ?? color) : color;
  const fillColor = doc.fillColor.bind(doc);
  const strokeColor = doc.strokeColor.bind(doc);
  doc.fillColor = (color, opacity) => fillColor(inCompanyColor(color), opacity);
  doc.strokeColor = (color, opacity) => strokeColor(inCompanyColor(color), opacity);
  return doc;
}

export type PdfOptions = PDFKit.PDFDocumentOptions & { landscape?: boolean };

/** Starts a PDF in a design already read, without touching the database. A4 unless told otherwise. */
export function createDesignedPdf(
  design: PdfDesign | undefined,
  { landscape, ...options }: PdfOptions
): PDFKit.PDFDocument {
  const doc = new PDFDocument({ size: "A4", layout: landscape ? "landscape" : "portrait", ...options });
  return design ? applyPdfDesign(doc, design) : doc;
}

/** The name of the company the document was made for, or "" when it was not given one. */
export function pdfCompanyName(doc: PDFKit.PDFDocument): string {
  return designs.get(doc)?.heading ?? "";
}

/** The logo the company saved, ready for `doc.image`. Null when it saved none. */
export function savedPdfLogo(doc: PDFKit.PDFDocument): Buffer | null {
  const dataUrl = designs.get(doc)?.appearance.logoDataUrl;
  return dataUrl ? Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64") : null;
}

/**
 * Draws the company logo in the middle of the page, at `y` or where the text has
 * reached, and moves `doc.y` below it: the bottom of the picture is empty, so the
 * text starts there. False when it cannot be read: a report is still made without it.
 */
export function drawCompanyLogo(doc: PDFKit.PDFDocument, { width = 220, y = doc.y } = {}): boolean {
  const saved = savedPdfLogo(doc);
  if (!saved && !fs.existsSync(COMPANY_LOGO_PATH)) return false;
  const x = (doc.page.width - width) / 2;
  try {
    if (saved) {
      doc.image(saved, x, y, { fit: [width, width * LOGO_TEXT_START - 6], align: "center", valign: "center" });
    } else doc.image(COMPANY_LOGO_PATH, x, y, { width });
    doc.y = Math.max(doc.y, y + width * LOGO_TEXT_START);
    return true;
  } catch {
    return false;
  }
}

/** The top of a report: the company's logo with its name below, in the middle of the page. */
export function drawCompanyHeading(
  doc: PDFKit.PDFDocument,
  { width, y, gap = 0.4 }: { width?: number; y?: number; gap?: number } = {}
): void {
  drawCompanyLogo(doc, { width, y });
  const name = pdfCompanyName(doc);
  if (name) {
    const { left, right } = doc.page.margins;
    const nameWidth = doc.page.width - left - right;
    doc.fontSize(12).fillColor(PDF.brand);
    if (containsArabic(name) && registerArabicFont(doc)) {
      const nameHeight = createArabicLayout(doc)(name, nameWidth, "left");
      const textWidth = Math.min(nameWidth, doc.widthOfString(name));
      createArabicLayout(doc)(name, nameWidth, "left", { x: left + (nameWidth - textWidth) / 2, y: doc.y });
      doc.y += nameHeight;
    } else doc.font("Helvetica-Bold").text(name, left, doc.y, { width: nameWidth, align: "center" });
    doc.font("Helvetica").fillColor(PDF.ink);
  }
  doc.moveDown(gap);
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

type ArabicLayout = (value: string, width: number, align: string, at?: { x: number; y: number }) => number;

/**
 * Wraps and draws text that has Arabic in it, and returns its height. Without `at` it only measures.
 * PDFKit joins and reverses the letters of an Arabic word itself, so each word is
 * passed as it was typed and only the order of the words is worked out here.
 * Without a direction, the first letter of the text decides it.
 */
export function createArabicLayout(doc: PDFKit.PDFDocument, direction?: "rtl" | "ltr"): ArabicLayout {
  const lineRuns = (raw: string, base: "rtl" | "ltr" | undefined) => {
    const isolated = raw.replace(/[$€£]\s*[\d,.]+/g, "\u200e$&\u200e");
    const levels = bidi.getEmbeddingLevels(isolated, base);
    const visual = bidi.getReorderedString(isolated, levels).replace(/\u200e/g, "");
    return visual
      .split(/([\p{Script=Arabic}\p{M}\u200c\u200d]+)/u)
      .filter(Boolean)
      .map((part) => (/\p{Letter}/u.test(part) && containsArabic(part) ? Array.from(part).reverse().join("") : part));
  };

  return (value, width, align, at) => {
    doc.font("Arabic");
    const base = direction ?? (bidi.getEmbeddingLevels(value).paragraphs[0]?.level === 1 ? "rtl" : "ltr");
    const lineHeight = doc.currentLineHeight(true);
    let height = 0;
    const widthOf = (raw: string) => lineRuns(raw, base).reduce((sum, part) => sum + doc.widthOfString(part), 0);
    const draw = (raw: string) => {
      if (at) {
        let x = at.x + (align === "right" ? width - widthOf(raw) : 0);
        for (const part of lineRuns(raw, base)) {
          doc.text(part, x, at.y + height, { lineBreak: false });
          x += doc.widthOfString(part);
        }
      }
      height += lineHeight;
    };
    const addWord = (line: string, word: string) => {
      let pending = line;
      if (pending && widthOf((pending + word).trimEnd()) > width) {
        draw(pending.trimEnd());
        pending = "";
      }
      if (widthOf(word.trimEnd()) <= width) return pending + word;
      for (const char of word) {
        if (pending && widthOf(pending + char) > width) {
          draw(pending);
          pending = "";
        }
        pending += char;
      }
      return pending;
    };
    for (const paragraph of value.split("\n")) {
      draw((paragraph.match(/\S+\s*/gu) ?? []).reduce(addWord, "").trimEnd());
    }
    return height;
  };
}
