import type { Request } from "express";
import type ExcelJS from "exceljs";
import { loadRefSacReport } from "../../../services/factory/ref-sac-report/refSacReport";
import { appendRefSacStockWorksheet } from "../../../services/factory/refSacReportWorkbook";

/** The existing ordinary-bale workbook totals stay unchanged. A separate
 * sheet uses the same scoped, server-redacted independent-stock report.
 * No empty sheet is added to companies without independent stock. */
export async function appendIndependentInventoryExport(
  workbook: ExcelJS.Workbook, req: Request, companyId: number,
  locationId?: number, includeSelling = true
) {
  const report = await loadRefSacReport(req, {
    expectedCompanyId: companyId, locationId,
    includeSellPrice: includeSelling ? "1" : "0",
  }, false);
  return report.stock.length ? [appendRefSacStockWorksheet(workbook, report)] : [];
}
