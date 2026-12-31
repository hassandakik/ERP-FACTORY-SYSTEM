import { usePartnerName } from "@/hooks/usePartnerName";
import { useUsdReportProjection } from "@/hooks/use-usd-report-projection";
import { exportSalesReportExcel } from "../salesreportlegacy/exportExcel";
import type { SalesReportItem } from "../salesreportlegacy/types";

/** Writes the rows to Excel in the displayed currency, under the company's partner name. */
export function useSalesReportExport() {
  const projection = useUsdReportProjection();
  const partner = usePartnerName();
  return (rows: SalesReportItem[]) => exportSalesReportExcel(rows, partner, projection);
}
