import bidiFactory from "bidi-js";
import fs from "fs";
import path from "path";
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

/**
 * Draws the company logo in the middle of the page, at `y` or where the text has
 * reached, and moves `doc.y` below it: the bottom of the picture is empty, so the
 * text starts there. False when it cannot be read: a report is still made without it.
 */
export function drawCompanyLogo(doc: PDFKit.PDFDocument, { width = 220, y = doc.y } = {}): boolean {
  if (!fs.existsSync(COMPANY_LOGO_PATH)) return false;
  try {
    doc.image(COMPANY_LOGO_PATH, (doc.page.width - width) / 2, y, { width });
    doc.y = Math.max(doc.y, y + width * LOGO_TEXT_START);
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
