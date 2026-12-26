import { historicalLedgerExportColumns } from "@/lib/historicalLedgerExportColumns";
import {
  erpCanDenialMessage as canDenialMessage,
  erpReportFileName,
  exportErpReportRowsExcel,
  useErpCan as useCan,
} from "@/erp-core";
import { useToast } from "@/hooks/use-toast";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { suppliersCatalog } from "@/i18n/catalog/suppliers";
import type { SupplierLedgerRow, SupplierWithStats } from "./supplierDisplay";
import { filterSupplierLedgerForExport, supplierLedgerToExportRows, type SupplierDateFilter } from "./ledgerSummaries";

/** Excel export of the open supplier's ledger, as filtered on screen. */
export function useSupplierLedgerExport({
  selectedSupplier,
  unifiedLedger,
  destinationFilter,
  dateFilter,
  companyName,
}: {
  selectedSupplier: SupplierWithStats | null;
  unifiedLedger: SupplierLedgerRow[];
  destinationFilter: string;
  dateFilter: SupplierDateFilter;
  companyName: string | undefined;
}) {
  const { t } = useModuleTranslation(suppliersCatalog);
  const { toast } = useToast();
  const mayExportSupplier = useCan("erp.suppliers", "export", { legacyAllowed: true, featureKey: "exp_excel" });

  const handleExportToExcel = async () => {
    if (!selectedSupplier || unifiedLedger.length === 0) return;
    if (!mayExportSupplier.allowed) {
      toast({
        title: t("suppliers.exportUnavailable"),
        description: canDenialMessage(mayExportSupplier.reason),
        variant: "destructive",
      });
      return;
    }
    const exportRows = filterSupplierLedgerForExport(unifiedLedger, destinationFilter, dateFilter);
    if (!exportRows.length) {
      toast({ title: t("suppliers.noTransactionsToExport"), description: t("suppliers.changeTheDestinationOr") });
      return;
    }
    await exportErpReportRowsExcel({
      rows: supplierLedgerToExportRows(exportRows),
      ...historicalLedgerExportColumns,
      sheetName: "Supplier Ledger",
      fileName: erpReportFileName(`${selectedSupplier.legalName}_Ledger`, "xlsx"),
      universalDesign: true,
      companyName,
    });
  };

  return { handleExportToExcel, mayExportSupplier };
}
