// Extracted from ./_helpers.ts to keep that module under the source-size cap.
import { createCompanyPdf } from "../../services/companyPdf";
import { PDF } from "@shared/reportColors";
import { drawCompanyHeading, streamPdf } from "../../lib/pdfDocument";
import { createPdfTable, type PdfTable } from "../../lib/pdfTable";

/**
 * What the supplier-usage report writers need from the HTTP response: a
 * writable stream to pipe or end the file into, plus `setHeader`. An Express
 * `Response` is one.
 */
export interface ReportDownloadResponse extends NodeJS.WritableStream {
  setHeader(name: string, value: number | string | readonly string[]): unknown;
}

export function addPdfBranding(doc: PDFKit.PDFDocument) {
  drawCompanyHeading(doc);
  doc.font("Helvetica");
}

/** One material line contributing to a bale in the supplier-usage report. */
export type SupplierUsageBaleMaterial = {
  containerId: number | null;
  containerNumber: string;
  weightKg: number;
  costPerKg: number;
  totalCost: number;
};

/** One bale row in the supplier-usage report. */
export type SupplierUsageBaleRow = {
  baleId: number;
  baleCode: string | null;
  referenceNumber: string;
  productName: string;
  supplierName: string;
  weightKg: number;
  costPerKg: number;
  totalCost: number;
  date: string;
  materials: SupplierUsageBaleMaterial[];
};

/** One supplier row in the supplier-usage report. */
export type SupplierUsageSummaryRow = {
  supplierId: number;
  supplierName: string;
  openingBalance: number;
  totalPurchasedKg: number;
  totalUsedKg: number;
  remaining: number;
  avgCostPerKg: number;
  costPerBale: number;
  totalBales: number;
  totalCost: number;
  bales: unknown[];
};

export async function generatePdf(
  res: ReportDownloadResponse,
  company: { id: number },
  startDate: string,
  endDate: string,
  supplierSummaries: SupplierUsageSummaryRow[],
  baleBreakdown: SupplierUsageBaleRow[],
  hideAllCosts: boolean
) {
  const doc = await createCompanyPdf(company.id, { margin: 40, size: "A4", layout: "landscape" });
  streamPdf(res, doc, `supplier_usage_report_${startDate}_${endDate}.pdf`);

  addPdfBranding(doc);
  doc.moveDown(0.3);
  doc.fontSize(14).text("Supplier Usage Report", { align: "center" });
  doc.moveDown(0.2);
  doc.fontSize(9).text(`Period: ${startDate} to ${endDate}`, { align: "center" });
  doc
    .fontSize(8)
    .text(`Generated: ${new Date().toISOString().replace("T", " ").substring(0, 19)}`, { align: "center" });
  doc.moveDown(1);

  doc.fontSize(12).text("Supplier Summary", { underline: true });
  doc.moveDown(0.5);

  const cost = (header: string) => (hideAllCosts ? [] : [{ header, width: 70 }]);
  const table = usageTable(doc, [
    { header: "Supplier", width: hideAllCosts ? 160 : 140 },
    { header: "Opening (KG)", width: hideAllCosts ? 100 : 85 },
    { header: "Purchased (KG)", width: hideAllCosts ? 105 : 90 },
    { header: "Used (KG)", width: hideAllCosts ? 95 : 80 },
    { header: "Remaining (KG)", width: hideAllCosts ? 105 : 90 },
    ...cost("Cost/KG"),
    ...cost("Cost/Bale"),
    { header: "Total Bales", width: hideAllCosts ? 90 : 70 },
  ]);

  for (const s of supplierSummaries) {
    table.row([
      s.supplierName,
      s.openingBalance.toFixed(3),
      s.totalPurchasedKg.toFixed(3),
      s.totalUsedKg.toFixed(3),
      s.remaining.toFixed(3),
      ...(hideAllCosts ? [] : [`$${s.avgCostPerKg.toFixed(4)}`, `$${s.costPerBale.toFixed(2)}`]),
      String(s.totalBales),
    ]);
  }

  if (baleBreakdown.length > 0) {
    drawBaleBreakdown(doc, baleBreakdown);
  }

  doc.end();
}

function usageTable(doc: PDFKit.PDFDocument, columns: { header: string; width: number }[]): PdfTable {
  return createPdfTable(doc, { columns, fontSize: 7, rowHeight: 13, paddingX: 1, header: { fontSize: 8 } });
}

function drawBaleBreakdown(doc: PDFKit.PDFDocument, baleBreakdown: SupplierUsageBaleRow[]) {
  doc.addPage();
  doc.fontSize(12).font("Helvetica-Bold").fillColor(PDF.ink);
  doc.text("Mixing Breakdown per Bale", 40, 40, { underline: true });
  doc.y = 65;

  const table = usageTable(doc, [
    { header: "Bale ID", width: 60 },
    { header: "Bale Code", width: 80 },
    { header: "Materials", width: 220 },
    { header: "KG Each", width: 130 },
    { header: "Total Weight", width: 90 },
    { header: "Date", width: 100 },
  ]);
  for (const bale of baleBreakdown) {
    table.row([
      String(bale.baleId),
      bale.baleCode ?? "",
      bale.materials.map((m) => m.containerNumber).join(", ") || "N/A",
      bale.materials.map((m) => m.weightKg.toFixed(3)).join(", ") || "N/A",
      bale.weightKg.toFixed(3),
      bale.date,
    ]);
  }
}
