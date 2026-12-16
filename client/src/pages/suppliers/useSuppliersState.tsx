import { usePositionStatement } from "@/hooks/use-position-statement";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { historicalLedgerExportColumns } from "@/lib/historicalLedgerExportColumns";
// Extracted from ./Suppliers.tsx to keep that module under the source-size cap.
import { searchIncludes } from "@shared/searchNormalization";
import type { ClientErrorLike } from "@/lib/clientError";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useDebounce } from "@/hooks/use-debounce";
import { queryClient } from "@/lib/queryClient";
import { ensureCompanyForNavigation } from "@/lib/ensureCompanyForNavigation";
import { useLocation } from "wouter";
import {
  erpCanDenialMessage as canDenialMessage,
  erpReportFileName,
  exportErpReportRowsExcel,
  useErpCan as useCan,
  useErpRecordChangeAccess as useExistingRecordChangeAccess,
} from "@/erp-core";
import { erpCompanyDataKey, invalidateErpDataFamilies } from "@/erp-core/erpData";
import { useToast } from "@/hooks/use-toast";
import { type Company, useCompany } from "@/contexts/CompanyContext";
import { useApplicationLanguageCode } from "@/contexts/ApplicationLanguageContext";
import { intercompanyTradingSetupText } from "@/i18n/intercompanyTradingSetupTranslations";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { suppliersApi } from "@/api/suppliersApi";
import { useEscapeBack } from "@/hooks/use-escape-back";
import { useSuppliersFilters } from "./useSuppliersFilters";
import type { SupplierLedgerRow, SupplierPurchaseOrder, SupplierWithStats } from "./supplierDisplay";
import { supplierLedgerToExportRows, filterSupplierLedgerForExport, voucherTabForType } from "./ledgerSummaries";
import type { SupplierDetailTab } from "./SupplierDetailDialog";
import { SuppliersSummaryStats } from "./SuppliersSummaryStats";
import { API } from "@/lib/api/endpoints";

function useSupplierDirectory(companyId: number | undefined) {
  return useQuery<SupplierWithStats[]>({
    queryKey: erpCompanyDataKey("/api/suppliers/stats", companyId),
    enabled: companyId != null,
  });
}

export function useSuppliersState() {
  const [selectedSupplier, setSelectedSupplier] = useState<SupplierWithStats | null>(null);
  const [dialogTab, setDialogTab] = useState<SupplierDetailTab>("transactions");
  const [destinationFilter, setDestinationFilter] = useState("all");
  const [supplierToDelete, setSupplierToDelete] = useState<{ id: number; name: string } | null>(null);

  useEscapeBack(selectedSupplier ? () => setSelectedSupplier(null) : null, { priority: "layer" });

  const { selectedCompany, selectCompany, companies: assignedCompanies } = useCompany();
  const isProperties = selectedCompany?.companyType === "properties";
  const tradingCopy = intercompanyTradingSetupText(useApplicationLanguageCode());
  const { formatAmount } = useCurrencyContext();
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const {
    filters: { companyFilter, hideZeroBalance, searchTerm, dateFilter, hidePayments },
    setFilter,
    resetFilters,
    hasActiveFilters,
    setCompanyFilter,
    setDateFilter,
    setHidePayments,
  } = useSuppliersFilters(selectedCompany?.id, isProperties);
  const debouncedSearch = useDebounce(searchTerm, 300);
  const mayDeleteSupplier = useCan("erp.suppliers", "delete", {
    legacyAllowed: !hasRolePermission(selectedCompany?.role, "pos.terminal"),
  });
  const mayExportSupplier = useCan("erp.suppliers", "export", { legacyAllowed: true, featureKey: "exp_excel" });
  // View Only and Create Only roles cannot change existing suppliers.
  const recordChanges = useExistingRecordChangeAccess();

  const deleteMutation = useMutation({
    mutationFn: (id: number) => {
      if (!mayDeleteSupplier.allowed) throw new Error(canDenialMessage(mayDeleteSupplier.reason));
      return suppliersApi.delete(id);
    },
    onSuccess: () => {
      void invalidateErpDataFamilies(queryClient, [API.suppliers.list.path]);
      toast({ title: "Supplier deleted" });
      setSupplierToDelete(null);
    },
    onError: (err: ClientErrorLike) => {
      if (err?._handledGlobally) return;
      toast({ title: "Delete failed", description: err.message, variant: "destructive" });
      setSupplierToDelete(null);
    },
  });

  // Stay in the current workspace when the source company is no longer
  // assigned to this user or the central, serialized switch is refused.
  const partyPath = (companyId: number | null | undefined, path: string) => {
    const company =
      assignedCompanies.find((entry) => entry.id === companyId) ?? companies.find((entry) => entry.id === companyId);
    return (company?.companyType === "properties" || (!company && isProperties) ? "/properties" : "") + path;
  };

  const navigateToCompanyRecord = async (companyId: number | null | undefined, path: string) => {
    const ready = await ensureCompanyForNavigation(companyId, selectedCompany, assignedCompanies, selectCompany);
    if (!ready) {
      const failedSwitch = "Could not switch company";
      toast({ title: failedSwitch, variant: "destructive" });
      return;
    }
    setSelectedSupplier(null);
    navigate(partyPath(companyId, path));
  };

  const handleTransactionClick = async (txn: SupplierLedgerRow) => {
    const tabName = voucherTabForType(txn.voucherType);
    const path = tabName ? `/vouchers?edit=${txn.voucherId}&tab=${tabName}` : `/voucher-detail/${txn.voucherId}`;
    await navigateToCompanyRecord(txn.companyId, path);
  };
  const { data: suppliers = [], isLoading, isError, refetch } = useSupplierDirectory(selectedCompany?.id);

  const { data: companies = [] } = useQuery<Company[]>({
    queryKey: [API.companies.list.path],
  });

  const unifiedLedgerUrl =
    companyFilter !== "all"
      ? `/api/suppliers/${selectedSupplier?.id}/unified-ledger?companyId=${companyFilter}`
      : `/api/suppliers/${selectedSupplier?.id}/unified-ledger`;

  const { data: unifiedLedger = [], isLoading: ledgerLoading } = useQuery<SupplierLedgerRow[]>({
    queryKey: erpCompanyDataKey(unifiedLedgerUrl, selectedCompany?.id),
    enabled: !!selectedSupplier && selectedCompany?.id != null,
  });

  const purchaseOrdersUrl =
    companyFilter !== "all"
      ? `/api/suppliers/${selectedSupplier?.id}/purchase-orders?companyId=${companyFilter}`
      : `/api/suppliers/${selectedSupplier?.id}/purchase-orders?includeAccessibleCompanies=1`;

  const { data: purchaseOrders = [], isLoading: posLoading } = useQuery<SupplierPurchaseOrder[]>({
    queryKey: erpCompanyDataKey(purchaseOrdersUrl, selectedCompany?.id),
    enabled: !!selectedSupplier && selectedCompany?.id != null,
  });

  const activeSuppliers = suppliers.filter((s) => s.active);
  const totalContainers = suppliers.reduce((sum, s) => sum + Number(s.containerCount || 0), 0);
  const totalBalance = suppliers.reduce((sum, s) => sum + Number(s.balance || 0), 0);

  const sortedSuppliers = [...suppliers]
    .filter((s) => (hideZeroBalance ? s.balance !== 0 : true))
    .filter((s) => !debouncedSearch.trim() || searchIncludes(s.legalName, debouncedSearch))
    .sort((a, b) => a.legalName.localeCompare(b.legalName));

  const handleSupplierClick = (supplier: SupplierWithStats) => {
    setSelectedSupplier(supplier);
    setCompanyFilter("all");
    setDestinationFilter("all");
    setDialogTab("transactions");
    setDateFilter("all");
  };

  usePositionStatement(selectedCompany?.id, suppliers, (supplier) => {
    handleSupplierClick(supplier);
    setCompanyFilter(String(selectedCompany?.id));
    setHidePayments(false);
  });

  const handleCloseDialog = () => {
    setSelectedSupplier(null);
    setCompanyFilter("all");
    setDestinationFilter("all");
    setDialogTab("transactions");
    setDateFilter("all");
  };

  const handlePOClick = async (po: SupplierPurchaseOrder) => {
    await navigateToCompanyRecord(po.companyId, `/purchase-orders/${po.id}/edit`);
  };

  const handleContainerClick = async (po: { companyId: number | null; containerId?: number | null }) => {
    if (!po.containerId) return;
    await navigateToCompanyRecord(po.companyId, `/containers/${po.containerId}`);
  };

  const handleExportToExcel = async () => {
    if (!selectedSupplier || unifiedLedger.length === 0) return;
    if (!mayExportSupplier.allowed) {
      toast({
        title: "Export unavailable",
        description: canDenialMessage(mayExportSupplier.reason),
        variant: "destructive",
      });
      return;
    }
    const exportRows = filterSupplierLedgerForExport(unifiedLedger, destinationFilter, dateFilter);
    if (!exportRows.length) {
      toast({ title: "No transactions to export", description: "Change the destination or date filter." });
      return;
    }
    await exportErpReportRowsExcel({
      rows: supplierLedgerToExportRows(exportRows),
      ...historicalLedgerExportColumns,
      sheetName: "Supplier Ledger",
      fileName: erpReportFileName(`${selectedSupplier.legalName}_Ledger`, "xlsx"),
      universalDesign: true,
      companyName: selectedCompany?.name,
    });
  };
  return {
    refetch,
    isError,
    activeSuppliers,
    companies,
    companyFilter,
    dateFilter,
    deleteMutation,
    destinationFilter,
    dialogTab,
    formatAmount,
    handleCloseDialog,
    handleContainerClick,
    handleExportToExcel,
    handlePOClick,
    handleSupplierClick,
    handleTransactionClick,
    hasActiveFilters,
    hidePayments,
    hideZeroBalance,
    isLoading,
    isProperties,
    ledgerLoading,
    mayDeleteSupplier,
    mayExportSupplier,
    navigate,
    posLoading,
    purchaseOrders,
    recordChanges,
    resetFilters,
    searchTerm,
    selectedCompany,
    selectedSupplier,
    setCompanyFilter,
    setDateFilter,
    setDestinationFilter,
    setDialogTab,
    setFilter,
    setHidePayments,
    setSupplierToDelete,
    sortedSuppliers,
    supplierToDelete,
    suppliers,
    totalBalance,
    totalContainers,
    tradingCopy,
    unifiedLedger,
  };
}

export function SuppliersSection({
  activeSuppliers,
  formatAmount,
  isLoading,
  totalBalance,
  totalContainers,
}: Pick<
  ReturnType<typeof useSuppliersState>,
  "activeSuppliers" | "formatAmount" | "isLoading" | "totalBalance" | "totalContainers"
>) {
  return (
    <SuppliersSummaryStats
      isLoading={isLoading}
      activeSuppliers={activeSuppliers}
      totalContainers={totalContainers}
      formatAmount={formatAmount}
      totalBalance={totalBalance}
    />
  );
}
