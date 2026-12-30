// Extracted from ./statement.ts
import { createCompanyPdf } from "../../../services/companyPdf";
import { PDF } from "@shared/reportColors";
import type { FileDates } from "../../../lib/fileDates";
import {
  containsArabic,
  createArabicLayout,
  drawCompanyHeading,
  registerArabicFont,
  streamPdf,
} from "../../../lib/pdfDocument";
import type { Response } from "express";
import { buildSafeFilename } from "../../../lib/contentDisposition";
import type { buildWorkerStatementEntries } from "../../../services/payroll/workerStatementEntries";
import type { WorkerStatementData } from "../../../services/payroll/workerStatementData";

export async function renderWorkerStatementPdf(
  {
    co,
    startDate,
    endDate,
    workerName,
    fileDates,
  }: Pick<Awaited<ReturnType<typeof buildWorkerStatementEntries>>, "co"> &
    Pick<WorkerStatementData, "startDate" | "endDate" | "workerName"> & { fileDates: FileDates },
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
  const fmtDate = (s: string) => fileDates.day(s.split("T")[0]);
  const periodStr =
    startDate && endDate
      ? `${fmtDate(startDate)} — ${fmtDate(endDate)}`
      : startDate
        ? `From ${fmtDate(startDate)}`
        : endDate
          ? `Up to ${fmtDate(endDate)}`
          : "All Time";
  const generatedStr = fileDates.day(new Date());

  const doc = await createCompanyPdf(co?.id, { margin: 40, size: "A4" });
  const hasArabicFont = registerArabicFont(doc);
  streamPdf(res, doc, buildSafeFilename(["statement", workerName], "pdf"));

  const arabicLayout = createArabicLayout(doc);

  // Header
  drawCompanyHeading(doc, { y: 20 });
  const titleY = doc.y;
  const wNameHasAr = hasArabicFont && containsArabic(workerName);
  doc.fontSize(10).fillColor(PDF.muted);
  if (wNameHasAr) arabicLayout(`كشف حساب: ${workerName}`, 515, "right", { x: 40, y: titleY });
  else doc.font("Helvetica").text(`Account Statement: ${workerName}`, 40, titleY, { width: 515, align: "center" });
  const headerBottom = titleY + 8;
  doc
    .moveTo(40, headerBottom + 4)
    .lineTo(555, headerBottom + 4)
    .lineWidth(0.5)
    .strokeColor(PDF.line)
    .stroke();
  doc.lineWidth(1).strokeColor(PDF.ink);

  const metaY = headerBottom + 10;
  doc.fillColor(PDF.ink).fontSize(8).font("Helvetica");
  doc.text(`Period: ${periodStr}`, 40, metaY);
  doc.text(`Generated: ${generatedStr}`, 40, doc.y + 2);
  doc.moveDown(0.5);
  return { sym, fmtAmt, fmtDate, doc };
}
