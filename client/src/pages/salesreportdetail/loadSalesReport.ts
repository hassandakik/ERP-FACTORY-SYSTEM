// Extracted from ./useSalesReportDetailModel.ts
import { captureCompanyReadSnapshot, assertCompanyReadSnapshot } from "@/lib/companyCacheScope";
import type { SalesReportItem } from "./types";
import { apiGetFresh } from "@/lib/api/request";
import { salesReportText } from "@/i18n/catalog/sales-report";

/** The company's sales report rows, read through the pipeline and checked against the company it was asked for. */
export async function loadSalesReport(apiUrl: string, signal: AbortSignal): Promise<SalesReportItem[]> {
  const scope = captureCompanyReadSnapshot();
  const result = await apiGetFresh(
    apiUrl,
    (status) =>
      status === 403
        ? salesReportText("sales-report.salesFinancialReportIs")
        : salesReportText("sales-report.failedToLoadSales"),
    { signal }
  );
  assertCompanyReadSnapshot(scope);
  if (!Array.isArray(result)) throw new Error(salesReportText("sales-report.invalidSalesReportResponse"));
  return result;
}
