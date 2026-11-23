import { useState } from "react";
import { downloadFromUrl, exportFileName } from "@/lib/exportFile";
import { useToast } from "@/hooks/use-toast";
import type { RetailCustomerSummary } from "@/pages/pos/retailWave2Types";

export interface RetailSalesExportFilters {
  receipt: string;
  search: string;
  barcode: string;
  dateFrom: string;
  dateTo: string;
  locationId: number | "";
}

/** Complete server-side CSV export; do not export the capped historyQuery results. */
export function useRetailSalesHistoryExport(
  submittedFilters: RetailSalesExportFilters | null,
  customer: RetailCustomerSummary | null
) {
  const { toast } = useToast();
  const [exporting, setExporting] = useState(false);

  async function exportFilteredSales() {
    if (!submittedFilters && !customer) return;
    const query = new URLSearchParams();
    // Customer-only history has no submitted filters: ignore unsent form edits.
    for (const [key, value] of Object.entries(submittedFilters ?? {})) {
      if (value !== null && value !== undefined && String(value).trim()) query.set(key, String(value));
    }
    if (customer) query.set("customerId", String(customer.id));
    setExporting(true);
    try {
      await downloadFromUrl(`/api/pos/retail/sales/export.csv?${query.toString()}`, {
        fileName: exportFileName("retail-sales-history", "csv", {
          from: submittedFilters?.dateFrom || undefined,
          to: submittedFilters?.dateTo || undefined,
        }),
        preferLocalFileName: true,
      });
      toast({ title: "Export successful", description: "The complete filtered sales history was downloaded." });
    } catch (error) {
      toast({
        title: "Export failed",
        description: error instanceof Error ? error.message : "Could not export sales history",
        variant: "destructive",
      });
    } finally {
      setExporting(false);
    }
  }
  return { exporting, exportFilteredSales };
}
