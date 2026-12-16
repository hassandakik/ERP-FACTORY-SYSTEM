// Extracted from ./useSalesReportDetailModel.ts
import { captureCompanyReadSnapshot, assertCompanyReadSnapshot } from "@/lib/companyCacheScope";
import type { SalesReportItem } from "./types";
import { apiGetFresh } from "@/lib/api/request";

/** The company's sales report rows, read through the pipeline and checked against the company it was asked for. */
export async function loadSalesReport(apiUrl: string, signal: AbortSignal): Promise<SalesReportItem[]> {
  const scope = captureCompanyReadSnapshot();
  const result = await apiGetFresh(
    apiUrl,
    (status) =>
      status === 403
        ? "Sales financial report is restricted for your account or location."
        : "Failed to load sales report",
    { signal }
  );
  assertCompanyReadSnapshot(scope);
  if (!Array.isArray(result)) throw new Error("Invalid sales report response");
  return result;
}
