// Extracted from ./statement.ts
import type { Response } from "express";
import { buildSafeFilename, contentDisposition } from "../../../lib/contentDisposition";
import path from "path";
import fs from "fs";
import type { handleGetFactoryWorkersIdStatementPdfStep2 } from "./handleGetFactoryWorkersIdStatementPdfStep2";
import type { handleGetFactoryWorkersIdStatementPdfStep1 } from "./handleGetFactoryWorkersIdStatementPdfStep1";

export async function handleGetFactoryWorkersIdStatementPdfStep3(
  {
    co,
    startDate,
    endDate,
    workerName,
  }: Pick<Awaited<ReturnType<typeof handleGetFactoryWorkersIdStatementPdfStep2>>, "co"> &
    Pick<
      Extract<Awaited<ReturnType<typeof handleGetFactoryWorkersIdStatementPdfStep1>>, { done: false }>,
      "startDate" | "endDate" | "workerName"
    >,
  res: Response
) {
  const baseCurrency = co?.baseCurrency ?? "USD";
  const currMap: Record<string, string> = { USD: "$ ", GBP: "£", EUR: "€", CFA: "CFA ", AED: "AED " };
  const sym = currMap[baseCurrency.toUpperCase()] ?? baseCurrency + " ";
  const fmtAmt = (n: number) =>
    sym +
    Math.abs(n)
      .toFixed(2)
      .replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const fmtDate = (s: string) =>
    new Date(s.split("T")[0] + "T00:00:00").toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  const periodStr =
    startDate && endDate
      ? `${fmtDate(startDate)} — ${fmtDate(endDate)}`
      : startDate
        ? `From ${fmtDate(startDate)}`
        : endDate
          ? `Up to ${fmtDate(endDate)}`
          : "All Time";
  const generatedStr = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });

  const PDFDocument = (await import("pdfkit")).default;
  const pathMod = await import("path");

  // Arabic font setup — always register so Arabic names render correctly
  const fontDir = pathMod.join(process.cwd(), "server", "fonts");
  const arabicFontPath = pathMod.join(fontDir, "Amiri-Regular.ttf");
  const hasArabicFont = fs.existsSync(arabicFontPath);

  const doc = new PDFDocument({ margin: 40, size: "A4" });
  if (hasArabicFont) doc.registerFont("Arabic", arabicFontPath);
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", contentDisposition(buildSafeFilename(["statement", workerName], "pdf")));
  doc.pipe(res);

  // Arabic reshaping helpers — always loaded
  let wConvertArabic: ((t: string) => string) | null = null;
  let wBidiInst: {
    getEmbeddingLevels: (t: string, d: string) => Record<string, unknown>;
    getReorderedString: (t: string, l: Record<string, unknown>) => string;
  } | null = null;
  try {
    const reshaperMod = require("arabic-reshaper") as { convertArabic: (t: string) => string };
    wConvertArabic = reshaperMod.convertArabic;
    const bidiFactory = require("bidi-js") as () => typeof wBidiInst;
    wBidiInst = bidiFactory();
  } catch {
    // Failure here is non-fatal and the surrounding flow continues deliberately.
  }

  const wContainsArabic = (text: string) => /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/.test(text);
  const wShapeText = (text: string): string => {
    if (!text || !wConvertArabic) return text;
    try {
      const reshaped = wConvertArabic(text);
      if (wBidiInst) {
        const levels = wBidiInst.getEmbeddingLevels(reshaped, "rtl");
        return wBidiInst.getReorderedString(reshaped, levels);
      }
      return reshaped;
    } catch {
      return text;
    }
  };

  // Render text with automatic Arabic font switching per cell
  const wRenderText = (text: string, x: number, yPos: number, w: number, align: "left" | "right") => {
    const hasAr = hasArabicFont && wContainsArabic(text);
    doc
      .font(hasAr ? "Arabic" : "Helvetica")
      .fontSize(7.5)
      .text(hasAr ? wShapeText(text) : text, x, yPos, { width: w, align: hasAr ? "right" : align });
  };

  // Header
  const wHmdLogoPath = path.join(process.cwd(), "server", "hmd-logo.png");
  if (fs.existsSync(wHmdLogoPath)) {
    try {
      doc.image(wHmdLogoPath, (doc.page.width - 220) / 2, 20, { width: 220 });
    } catch {
      // Failure here is non-fatal and the surrounding flow continues deliberately.
    }
  }
  const wNameHasAr = hasArabicFont && wContainsArabic(workerName);
  doc
    .fontSize(10)
    .font(wNameHasAr ? "Arabic" : "Helvetica")
    .fillColor("#555555")
    .text(wNameHasAr ? `كشف حساب: ${wShapeText(workerName)}` : `Account Statement: ${workerName}`, 40, 102, {
      width: 515,
      align: wNameHasAr ? "right" : "center",
    });

  const headerBottom = 110;
  doc
    .moveTo(40, headerBottom + 4)
    .lineTo(555, headerBottom + 4)
    .lineWidth(0.5)
    .strokeColor("#cccccc")
    .stroke();
  doc.lineWidth(1).strokeColor("#000000");

  const metaY = headerBottom + 10;
  doc.fillColor("#444444").fontSize(8).font("Helvetica");
  doc.text(`Period: ${periodStr}`, 40, metaY);
  doc.text(`Generated: ${generatedStr}`, 40, doc.y + 2);
  doc.moveDown(0.5);
  return { sym, fmtAmt, fmtDate, doc, wRenderText };
}
