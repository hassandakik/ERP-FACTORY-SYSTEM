// Extracted from ./accountStatementPdfGenerator.ts
import type { FileDates } from "./fileDates";
import { COMPANY_LOGO_PATH } from "./companyLogo";
import { containsArabic, createArabicLayout, pdfBytes, registerArabicFont } from "./pdfDocument";
import { createPdfTable, type PdfRowStyle } from "./pdfTable";
import type { buildAccountStatementRows } from "./buildAccountStatementRows";
import type { loadAccountStatementCompanyInfo } from "./loadAccountStatementCompanyInfo";

// PDFKit's standard fonts encode a tab as a single hex digit, corrupting
// the rest of that text run. Normalize before measuring and drawing the cell.
export function statementPdfParticulars(text: string): string {
  return text.replace(/\r\n?/g, "\n").replace(/\t+/g, " ");
}

export async function renderAccountStatementPdf({
  fileDates,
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
  Pick<Awaited<ReturnType<typeof loadAccountStatementCompanyInfo>>, "logoUrl" | "companyName"> & {
    fileDates: FileDates;
  }) {
  /** Ledger rows bring the day as text or, from some sources, as a Date. */
  const fmtDate = (value: string | Date | null | undefined) =>
    fileDates.day((value instanceof Date ? value.toISOString() : value)?.slice(0, 10));
  const periodStr =
    startDate && endDate
      ? `${fmtDate(startDate)} — ${fmtDate(endDate)}`
      : startDate
        ? `${t.from} ${fmtDate(startDate)}`
        : endDate
          ? `${t.upTo} ${fmtDate(endDate)}`
          : t.allTime;
  const generatedStr = fileDates.day(new Date());

  // ── 6. Build PDF ──
  const PDFDocument = (await import("pdfkit")).default;
  const fs = await import("fs");

  const doc = new PDFDocument({ margin: 36, size: "A4" });
  const hasArabicFont = registerArabicFont(doc);

  const boldFont = getBoldFont(isRTL, hasArabicFont);
  const normalFont = getNormalFont(isRTL, hasArabicFont);

  const arabicLayout = createArabicLayout(doc, isRTL ? "rtl" : "ltr");

  function drawText(value: string, x: number, y: number, width: number, align: "left" | "right", font: string) {
    if (hasArabicFont && containsArabic(value)) {
      doc.y = y + arabicLayout(value, width, align, { x, y });
      doc.font(font);
    } else doc.font(font).text(value, x, y, { width, align });
  }

  const LM = 36;
  const RM = 559; // 595 - 36
  const USABLE = RM - LM; // 523

  const bytes = pdfBytes(doc);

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
  doc.y += 4;

  const columns = [
    { header: t.colDate, width: 72, align },
    { header: t.colParticulars, width: 258, align },
    { header: t.colDebit, width: 64, align: "right" as const },
    { header: t.colCredit, width: 64, align: "right" as const },
    { header: t.colBalance, width: 65, align: "right" as const },
  ] as const;
  const table = createPdfTable(doc, {
    columns: isRTL ? columns.toReversed() : [...columns],
    bottom: 785,
    rowHeight: 15,
    header: { fill: "#1F3864", color: "#ffffff", height: 16 },
    stripe: "#F8F8F8",
    fonts: { normal: normalFont, bold: boldFont },
    direction: isRTL ? "rtl" : "ltr",
  });
  /** One row, given from the date to the balance; an Arabic statement shows it from the right. */
  const drawRow = (
    cells: [date: string, particulars: string, debit: string, credit: string, balance: string],
    style?: PdfRowStyle
  ) => table.row(isRTL ? cells.toReversed() : cells, style);
  return { fmtDate, doc, drawRow, bytes };

  function drawFallbackLogo() {
    if (logoWidth === 0) {
      if (fs.existsSync(COMPANY_LOGO_PATH)) {
        try {
          doc.image(COMPANY_LOGO_PATH, LM, headerY, { height: 44, fit: [70, 44] });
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
