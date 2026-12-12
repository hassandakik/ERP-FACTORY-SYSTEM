import { Search } from "lucide-react";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { useCanExportExcel } from "@/components/export/RowsExportMenu";
import { Button } from "@/components/ui/button";
import type { RetailCustomerSummary } from "@/pages/pos/retailTypes";
import { useRetailSalesHistoryExport, type RetailSalesExportFilters } from "./useRetailSalesHistoryExport";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";

interface RetailHistoryActionsProps {
  draft: RetailSalesExportFilters;
  submitted: RetailSalesExportFilters | null;
  submit: (filters: RetailSalesExportFilters) => void;
  customer: RetailCustomerSummary | null;
  headerFilters?: string;
}

/** Search the history, and export every sale matching the submitted filters as CSV. */
export function RetailHistoryActions({ draft, submitted, submit, customer, headerFilters }: RetailHistoryActionsProps) {
  const { t } = useModuleTranslation(retailCatalog);

  const { exporting, exportFilteredSales } = useRetailSalesHistoryExport(submitted, customer, headerFilters);
  // The server requires the same Excel/CSV export permission (exp_excel) as other list exports.
  const canExport = useCanExportExcel("retail.pos").allowed;
  return (
    <div className="flex flex-wrap gap-2">
      <Button onClick={() => submit({ ...draft })} data-testid="retail-history-search">
        <Search className="me-1 h-4 w-4" /> {t("retail.retailHistoryActions.search")}
      </Button>
      {canExport && (
        <ExportButton
          kind="csv"
          onClick={() => void exportFilteredSales()}
          disabled={!submitted && !customer}
          busy={exporting}
          data-testid="retail-history-export"
        />
      )}
    </div>
  );
}
