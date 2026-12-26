import { useState } from "react";
import { downloadFromUrl, exportFileName } from "@/lib/exportFile";
import { useToast } from "@/hooks/use-toast";
import type { RetailCustomerSummary } from "@/pages/pos/retailTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog, retailText } from "@/i18n/catalog/retail";

export interface RetailSalesExportFilters {
  receipt: string;
  search: string;
  barcode: string;
  dateFrom: string;
  dateTo: string;
  locationId: number | "";
}

/** Submitted filters and the selected customer as export query parameters. */
function exportQuery(submittedFilters: RetailSalesExportFilters | null, customer: RetailCustomerSummary | null) {
  const query = new URLSearchParams();
  // Customer-only history has no submitted filters: ignore unsent form edits.
  for (const [key, value] of Object.entries(submittedFilters ?? {})) {
    if (value !== null && value !== undefined && String(value).trim()) query.set(key, String(value));
  }
  if (customer) query.set("customerId", String(customer.id));
  return query;
}

/** Complete server-side CSV export; do not export the capped historyQuery results. */
export function useRetailSalesHistoryExport(
  submittedFilters: RetailSalesExportFilters | null,
  customer: RetailCustomerSummary | null,
  headerFilters = ""
) {
  const { t } = useModuleTranslation(retailCatalog);

  const { toast } = useToast();
  const [exporting, setExporting] = useState(false);

  async function exportFilteredSales() {
    if (!submittedFilters && !customer) return;
    const query = exportQuery(submittedFilters, customer);
    if (headerFilters) query.set("headerFilters", headerFilters);
    query.set("timeZone", Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
    setExporting(true);
    try {
      await downloadFromUrl(`/api/pos/retail/sales/export.csv?${query.toString()}`, {
        fileName: exportFileName("retail-sales-history", "csv", {
          from: submittedFilters?.dateFrom || undefined,
          to: submittedFilters?.dateTo || undefined,
        }),
        preferLocalFileName: true,
      });
      toast({
        title: t("retail.useRetailSalesHistoryExport.exportSuccessful"),
        description: t("retail.useRetailSalesHistoryExport.theCompleteFilteredSalesHistoryWas"),
      });
    } catch (error) {
      toast({
        title: t("retail.useRetailSalesHistoryExport.exportFailed"),
        description: error instanceof Error ? error.message : retailText("retail.couldNotExportSales"),
        variant: "destructive",
      });
    } finally {
      setExporting(false);
    }
  }
  return { exporting, exportFilteredSales };
}
