// Extracted from ./accountStatementPdfGenerator.ts
import bidiFactory from "bidi-js";
import type { buildAccountStatementRows } from "./buildAccountStatementRows";
import type { loadAccountStatementCompanyInfo } from "./loadAccountStatementCompanyInfo";

// PDFKit's standard fonts encode a tab as a single hex digit, corrupting
// the rest of that text run. Normalize before measuring and drawing the cell.
export function statementPdfParticulars(text: string): string {
  return text.replace(/\r\n?/g, "\n").replace(/\t+/g, " ");
}

/** Reorders each wrapped line, keeping each Arabic word in logical order for PDFKit's fontkit shaper. */
function createArabicLayout(doc: PDFKit.PDFDocument, isRTL: boolean) {
  const bidi = bidiFactory();
  const containsArabic = (text: string) => /\p{Script=Arabic}/u.test(text);

  // Reorder each wrapped line, keeping each Arabic word in logical order
  // for PDFKit's fontkit shaper. Pre-shaping it would reverse it twice.
  function arabicLayout(value: string, width: number, align: string, at?: { x: number; y: number }) {
    doc.font("Arabic");
    const lineHeight = doc.currentLineHeight(true);
    let height = 0;
    function line(raw: string, draw: boolean) {
      const isolated = raw.replace(/[$€£]\s*[\d,.]+/g, "\u200e$&\u200e");
      const levels = bidi.getEmbeddingLevels(isolated, isRTL ? "rtl" : "ltr");
      const visual = bidi.getReorderedString(isolated, levels).replace(/\u200e/g, "");
      const runs = visual
        .split(/([\p{Script=Arabic}\p{M}\u200c\u200d]+)/u)
        .filter(Boolean)
        .map((part) => (/\p{Letter}/u.test(part) && containsArabic(part) ? Array.from(part).reverse().join("") : part));
      const size = runs.reduce((sum, part) => sum + doc.widthOfString(part), 0);
      if (draw && at) {
        let x = at.x + (align === "right" ? width - size : 0);
        for (const part of runs) {
          doc.text(part, x, at.y + height, { lineBreak: false });
          x += doc.widthOfString(part);
        }
      }
      if (draw) height += lineHeight;
      return size;
    }
    for (const paragraph of value.split("\n")) {
      let pending = "";
      for (const word of paragraph.match(/\S+\s*/gu) ?? []) {
        if (pending && line((pending + word).trimEnd(), false) > width) {
          line(pending.trimEnd(), true);
          pending = "";
        }
        if (line(word.trimEnd(), false) > width) {
          for (const char of word) {
            if (pending && line(pending + char, false) > width) {
              line(pending, true);
              pending = "";
            }
            pending += char;
          }
        } else pending += word;
      }
      line(pending.trimEnd(), true);
    }
    return height;
  }
  return { containsArabic, arabicLayout };
}

export async function renderAccountStatementPdf({
  startDate,
  endDate,
  t,
  isRTL,
  accountName,
  logoUrl,
  companyName,
}: Pick<
  Awaited<ReturnType<typeof buildAccountStatementRows>>,
  "startDate" | "endDate" | "t" | "isRTL" | "accountName"
> &
  Pick<Awaited<ReturnType<typeof loadAccountStatementCompanyInfo>>, "logoUrl" | "companyName">) {
  const fmtDate = (s: unknown) => {
    if (!s) return "";
    const str = typeof s === "string" ? s : s instanceof Date ? s.toISOString() : String(s);
    const d = new Date(str.split("T")[0] + "T00:00:00");
    return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
  };
  const periodStr =
    startDate && endDate
      ? `${fmtDate(startDate)} — ${fmtDate(endDate)}`
      : startDate
        ? `${t.from} ${fmtDate(startDate)}`
        : endDate
          ? `${t.upTo} ${fmtDate(endDate)}`
          : t.allTime;
  const generatedStr = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });

  // ── 6. Build PDF ──
  const PDFDocument = (await import("pdfkit")).default;
  const fs = await import("fs");
  const pathMod = await import("path");

  const fontDir = pathMod.join(process.cwd(), "server", "fonts");
  const arabicFontPath = pathMod.join(fontDir, "Amiri-Regular.ttf");
  const hasArabicFont = fs.existsSync(arabicFontPath);

  const doc = new PDFDocument({ margin: 36, size: "A4" });
  if (hasArabicFont) doc.registerFont("Arabic", arabicFontPath);

  const boldFont = getBoldFont(isRTL, hasArabicFont);
  const normalFont = getNormalFont(isRTL, hasArabicFont);

  const { containsArabic, arabicLayout } = createArabicLayout(doc, isRTL);

  function drawText(value: string, x: number, y: number, width: number, align: "left" | "right", font: string) {
    if (hasArabicFont && containsArabic(value)) {
      doc.y = y + arabicLayout(value, width, align, { x, y });
      doc.font(font);
    } else doc.font(font).text(value, x, y, { width, align });
  }

  // ── Column layout (5 cols) ──
  // Left margin=36, right margin=36, page width=595 → usable=523
  // DATE(72) | PARTICULARS(258) | DEBIT(64) | CREDIT(64) | BALANCE(65) = 523
  const LM = 36;
  const RM = 559; // 595 - 36
  const USABLE = RM - LM; // 523
  const colDefs = isRTL
    ? [
        { label: t.colBalance, x: LM, w: 65, align: "right" as const },
        { label: t.colCredit, x: LM + 65, w: 64, align: "right" as const },
        { label: t.colDebit, x: LM + 129, w: 64, align: "right" as const },
        { label: t.colParticulars, x: LM + 193, w: 258, align: "right" as const },
        { label: t.colDate, x: LM + 451, w: 72, align: "right" as const },
      ]
    : [
        { label: t.colDate, x: LM, w: 72, align: "left" as const },
        { label: t.colParticulars, x: LM + 72, w: 258, align: "left" as const },
        { label: t.colDebit, x: LM + 330, w: 64, align: "right" as const },
        { label: t.colCredit, x: LM + 394, w: 64, align: "right" as const },
        { label: t.colBalance, x: LM + 458, w: 65, align: "right" as const },
      ];

  const PAGE_H = 841.89;
  const MARGIN_BOTTOM = 56;
  const FONT_SIZE = 8;
  const HDR_H = 16;
  const MIN_ROW_H = 14;

  const chunks: Buffer[] = [];
  doc.on("data", (chunk: Buffer) => chunks.push(chunk));

  // ── Header block ──
  const headerY = 36;
  let logoWidth = 0;

  // Try company logo

  drawCompanyLogo();
  // Fallback: try hmd-logo.png

  drawFallbackLogo();

  const textX = LM + logoWidth;
  const textW = USABLE - logoWidth;

  const align = isRTL ? "right" : "left";
  doc.fontSize(16).fillColor("#1F3864");
  drawText(companyName, textX, headerY, textW, align, boldFont);
  doc.fontSize(10).fillColor("#333333");
  drawText(`${t.accountStatement}: ${accountName}`, textX, doc.y + 2, textW, align, normalFont);

  const afterHeader = Math.max(doc.y, headerY + 50);
  doc
    .moveTo(LM, afterHeader + 6)
    .lineTo(RM, afterHeader + 6)
    .lineWidth(0.75)
    .strokeColor("#1F3864")
    .stroke();
  doc.lineWidth(1).strokeColor("#000000");

  const metaY = afterHeader + 12;
  doc.fillColor("#555555").fontSize(8).font(normalFont);
  drawText(`${t.period}: ${periodStr}`, LM, metaY, USABLE, align, normalFont);
  drawText(`${t.generated}: ${generatedStr}`, LM, doc.y + 2, USABLE, align, normalFont);
  doc.moveDown(0.6);
  return {
    fmtDate,
    hasArabicFont,
    doc,
    boldFont,
    normalFont,
    containsArabic,
    arabicLayout,
    drawText,
    LM,
    USABLE,
    colDefs,
    PAGE_H,
    MARGIN_BOTTOM,
    FONT_SIZE,
    HDR_H,
    MIN_ROW_H,
    chunks,
  };

  function drawFallbackLogo() {
    if (logoWidth === 0) {
      const fallbackLogo = pathMod.join(process.cwd(), "server", "hmd-logo.png");
      if (fs.existsSync(fallbackLogo)) {
        try {
          doc.image(fallbackLogo, LM, headerY, { height: 44, fit: [70, 44] });
          logoWidth = 80;
        } catch {
          // Failure here is non-fatal and the surrounding flow continues deliberately.
        }
      }
    }
  }

  function drawCompanyLogo() {
    if (logoUrl && logoUrl.startsWith("/")) {
      const logoPath = `.${logoUrl}`;
      if (fs.existsSync(logoPath)) {
        try {
          doc.image(logoPath, LM, headerY, { height: 44, fit: [70, 44] });
          logoWidth = 80;
        } catch {
          // Failure here is non-fatal and the surrounding flow continues deliberately.
        }
      }
    }
  }
}

function getBoldFont(isRTL: boolean, hasArabicFont: boolean) {
  return isRTL && hasArabicFont ? "Arabic" : "Helvetica-Bold";
}

function getNormalFont(isRTL: boolean, hasArabicFont: boolean) {
  return isRTL && hasArabicFont ? "Arabic" : "Helvetica";
}
