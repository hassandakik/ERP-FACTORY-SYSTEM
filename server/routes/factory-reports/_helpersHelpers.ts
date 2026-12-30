// Extracted from ./_helpers.ts
import { createCompanyPdf } from "../../services/companyPdf";
import { sendFinancialReport } from "../../services/companyReportWorkbook";
import { addCompanyHeading } from "../../lib/excelSheet";
import type { CompanyDocumentIdentity } from "../../services/companyDocumentIdentity";
import { streamPdf } from "../../lib/pdfDocument";
import ExcelJS from "exceljs";
import { addPdfBranding, type ReportDownloadResponse } from "./_helpersGeneratePdf";

export async function generateEmptyPdf(
  res: ReportDownloadResponse,
  companyId: number,
  startDate: string,
  endDate: string
) {
  const doc = await createCompanyPdf(companyId, { margin: 40, size: "A4" });
  streamPdf(res, doc, `supplier_usage_report_${startDate}_${endDate}.pdf`);

  addPdfBranding(doc);
  doc.moveDown(0.5);
  doc.fontSize(14).text("Supplier Usage Report", { align: "center" });
  doc.moveDown(0.3);
  doc.fontSize(10).text(`Period: ${startDate} to ${endDate}`, { align: "center" });
  doc.moveDown(2);
  doc.fontSize(12).text("No data found for the selected period and filters.", { align: "center" });

  doc.end();
}

export async function generateEmptyExcel(
  res: ReportDownloadResponse,
  company: CompanyDocumentIdentity,
  startDate: string,
  endDate: string
) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Summary");
  addCompanyHeading(workbook, sheet, company, { columns: 6, logoColumn: 1.5 });
  const rnTitle = sheet.addRow(["Supplier Usage Report"]);
  rnTitle.getCell(1).font = { bold: true, size: 13 };
  rnTitle.getCell(1).alignment = { horizontal: "center" };
  sheet.addRow([`Period: ${startDate} to ${endDate}`]);
  sheet.addRow([]);
  sheet.addRow(["No data found for the selected period and filters."]);

  await sendFinancialReport(res, workbook, `supplier_usage_report_${startDate}_${endDate}.xlsx`, company.appearance);
}

/** A factory_mix_batch_sources row as the supplier-usage report reads it. */
export type MixSourceRow = {
  mixBatchId: number | null;
  containerId: number | null;
  weightKg: string | null;
  costPerKg: string | null;
  totalCost: string | null;
};
