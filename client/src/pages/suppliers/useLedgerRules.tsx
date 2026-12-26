import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { supplierLedgerColumns } from "./supplierColumns";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { suppliersCatalog } from "@/i18n/catalog/suppliers";
export function useLedgerRules({
  displayedRows,
  supplier,
  companyFilter,
  destinationFilter,
  dateFilter,
  hidePayments,
}: {
  displayedRows: import("./supplierDisplay").SupplierLedgerRow[];
  supplier: import("./supplierDisplay").SupplierWithStats | null;
  companyFilter: string;
  destinationFilter: string;
  dateFilter: import("./ledgerSummaries").SupplierDateFilter;
  hidePayments: boolean;
}) {
  const { t } = useModuleTranslation(suppliersCatalog);
  return useToolbarColumnRules(
    displayedRows,
    supplierLedgerColumns,
    `supplier-ledger:${supplier?.id ?? "none"}:${companyFilter}:${destinationFilter}:${dateFilter}:${hidePayments}`,
    "supplier-ledger",
    t("suppliers.supplierTransactions")
  );
}
