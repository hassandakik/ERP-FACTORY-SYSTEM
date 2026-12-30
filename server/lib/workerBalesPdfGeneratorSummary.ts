// Extracted from ./workerBalesPdfGenerator.ts
import { PDF } from "@shared/reportColors";

import {
  BORDER,
  GREY,
  LIGHT_NAVY,
  NAVY,
  SLATE,
  fill,
  isArabic,
  stroke,
  type WorkerSummaryRow,
} from "./workerBalesPdfGeneratorHelpers";

export interface WorkerBalesSummaryArgs {
  doc: PDFKit.PDFDocument;
  y: number;
  LM: number;
  PAGE_W: number;
  date: string;
  workerCount: number;
  grandBales: number;
  grandKg: number;
  summaryRows: WorkerSummaryRow[];
  HAS_AMIRI: boolean;
}

export function drawWorkerBalesSummary(args: WorkerBalesSummaryArgs): void {
  const { doc, LM, PAGE_W, date, workerCount, grandBales, grandKg, summaryRows, HAS_AMIRI } = args;
  let y = args.y;

  // ── Worker Summary ────────────────────────────────────────────────────────
  const S_ROW_H = 16;
  const S_HDR_H = 20;
  const S_COL_W = PAGE_W * 0.55;
  const S_COL_B = PAGE_W * 0.2;
  const S_COL_KG = PAGE_W - S_COL_W - S_COL_B;

  const summaryNeeded = S_HDR_H + (summaryRows.length + 1) * S_ROW_H + 50;
  const bottom = doc.page.height - doc.page.margins.bottom;
  if (y + summaryNeeded > bottom) {
    doc.addPage();
    y = doc.page.margins.top;
  }

  // Summary title bar
  fill(doc, NAVY);
  doc.rect(LM, y, PAGE_W, S_HDR_H + 4).fill();
  doc.font("Helvetica-Bold").fontSize(12);
  fill(doc, PDF.white);
  doc.text("Worker Summary", LM + 4, y + 7, { width: PAGE_W * 0.5 });
  doc.font("Helvetica").fontSize(8);
  doc.text(`${date}  ·  ${workerCount} workers  ·  ${grandBales} BL`, LM + PAGE_W * 0.45, y + 9, {
    width: PAGE_W * 0.5,
    align: "right",
  });
  y += S_HDR_H + 4 + 4;

  // Summary column headers
  fill(doc, PDF.brandSoft);
  doc.rect(LM, y, PAGE_W, S_HDR_H).fill();
  stroke(doc, NAVY);
  doc
    .moveTo(LM, y + S_HDR_H)
    .lineTo(LM + PAGE_W, y + S_HDR_H)
    .lineWidth(0.75)
    .stroke();
  doc.font("Helvetica-Bold").fontSize(8.5);
  fill(doc, NAVY);
  doc.text("Worker", LM + 4, y + 6, { width: S_COL_W - 8 });
  doc.text("BL", LM + S_COL_W + 2, y + 6, { width: S_COL_B - 4, align: "right" });
  doc.text("Total Weight (kg)", LM + S_COL_W + S_COL_B + 2, y + 6, { width: S_COL_KG - 4, align: "right" });
  y += S_HDR_H;

  summaryRows.forEach((r, idx) => {
    fill(doc, idx % 2 === 0 ? PDF.white : GREY);
    doc.rect(LM, y, PAGE_W, S_ROW_H).fill();
    stroke(doc, BORDER);
    doc
      .moveTo(LM, y + S_ROW_H)
      .lineTo(LM + PAGE_W, y + S_ROW_H)
      .lineWidth(0.3)
      .stroke();

    const arabic = HAS_AMIRI && isArabic(r.worker);
    if (arabic) {
      doc.font("Amiri").fontSize(9.5);
      fill(doc, NAVY);
      doc.text(r.worker, LM + 4, y + 3, {
        width: S_COL_W - 8,
        align: "right",
        features: ["rtla", "arab"] as PDFKit.Mixins.OpenTypeFeatures[] | undefined,
      });
    } else {
      doc.font("Helvetica-Bold").fontSize(9);
      fill(doc, SLATE);
      doc.text(r.worker, LM + 4, y + 4, { width: S_COL_W - 8 });
    }

    doc.font("Helvetica-Bold").fontSize(9);
    fill(doc, LIGHT_NAVY);
    doc.text(String(r.count), LM + S_COL_W + 2, y + 4, { width: S_COL_B - 4, align: "right" });

    doc.font("Helvetica").fontSize(9);
    fill(doc, SLATE);
    doc.text(r.totalKg.toFixed(0), LM + S_COL_W + S_COL_B + 2, y + 4, { width: S_COL_KG - 4, align: "right" });
    y += S_ROW_H;
  });

  // Grand total
  fill(doc, NAVY);
  doc.rect(LM, y, PAGE_W, S_ROW_H).fill();
  doc.font("Helvetica-Bold").fontSize(9);
  fill(doc, PDF.white);
  doc.text("TOTAL", LM + 4, y + 4, { width: S_COL_W - 8 });
  doc.text(String(grandBales), LM + S_COL_W + 2, y + 4, { width: S_COL_B - 4, align: "right" });
  doc.text(grandKg.toFixed(0), LM + S_COL_W + S_COL_B + 2, y + 4, { width: S_COL_KG - 4, align: "right" });
}
