// Extracted from ./POSDaybook.tsx to keep that module under the source-size cap.
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Skeleton } from "@/components/ui/skeleton";
import type { Voucher } from "./posdaybook/types";
import { usePOSDaybookViewState } from "./usePOSDaybookViewState";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

export function usePOSDaybookState() {
  const {
    canEditDaybook,
    canSeeProfitCost,
    christmasSetting,
    currentUser,
    columnVouchers,
    headerMenus,
    detailsLoading,
    error,
    filteredVouchers,
    formatCashAmount,
    formatDisplayDate,
    hasActiveFilters,
    hiddenRowIds,
    isAdminOrOwner,
    isError,
    isLoading,
    isLoadingUser,
    isPOS,
    navigate,
    optionalVoucher,
    pagination,
    periodFilter,
    recordChanges,
    refetch,
    resetFilters,
    searchedVouchers,
    selectedCompany,
    selectedVoucher,
    setFilter,
    setHiddenRowIds,
    setOptionalVoucher,
    setSelectedVoucher,
    setTransactionKind,
    setTransactionSearch,
    showHidden,
    toast,
    transactionKind,
    transactionSearch,
    visibleVouchers,
    voucherDetails,
    whatsappMutation,
  } = usePOSDaybookViewState();
  const {
    clearAllFilters,
    kindLabels,
    kpiValue,
    optionalMutation,
    salesOnly,
    searchTerm,
    showState,
    subtitle,
    totalSales,
    transfersOnly,
  } = usePOSDaybookOptionalSale({
    filteredVouchers,
    formatDisplayDate,
    isError,
    isLoading,
    isLoadingUser,
    periodFilter,
    recordChanges,
    resetFilters,
    searchedVouchers,
    setOptionalVoucher,
    setSelectedVoucher,
    setTransactionKind,
    setTransactionSearch,
    toast,
    transactionSearch,
  });
  return {
    canEditDaybook,
    canSeeProfitCost,
    christmasSetting,
    clearAllFilters: () => {
      clearAllFilters();
      headerMenus.clear();
    },
    currentUser,
    columnVouchers,
    headerMenus,
    detailsLoading,
    error,
    formatCashAmount,
    hasActiveFilters,
    hiddenRowIds,
    isAdminOrOwner,
    isError,
    isLoading,
    isLoadingUser,
    isPOS,
    kindLabels,
    kpiValue,
    navigate,
    optionalMutation,
    optionalVoucher,
    pagination,
    periodFilter,
    recordChanges,
    refetch,
    salesOnly,
    searchTerm,
    searchedVouchers,
    selectedCompany,
    selectedVoucher,
    setFilter,
    setHiddenRowIds,
    setOptionalVoucher,
    setSelectedVoucher,
    setTransactionKind,
    setTransactionSearch,
    showHidden,
    showState,
    subtitle,
    totalSales,
    transactionKind,
    transactionSearch,
    transfersOnly,
    visibleVouchers,
    voucherDetails,
    whatsappMutation,
  };
}

function usePOSDaybookOptionalSale({
  filteredVouchers,
  formatDisplayDate,
  isError,
  isLoading,
  isLoadingUser,
  periodFilter,
  recordChanges,
  resetFilters,
  searchedVouchers,
  setOptionalVoucher,
  setSelectedVoucher,
  setTransactionKind,
  setTransactionSearch,
  toast,
  transactionSearch,
}: Pick<
  Awaited<ReturnType<typeof usePOSDaybookViewState>>,
  | "filteredVouchers"
  | "formatDisplayDate"
  | "isError"
  | "isLoading"
  | "isLoadingUser"
  | "periodFilter"
  | "recordChanges"
  | "resetFilters"
  | "searchedVouchers"
  | "setOptionalVoucher"
  | "setSelectedVoucher"
  | "setTransactionKind"
  | "setTransactionSearch"
  | "toast"
  | "transactionSearch"
>) {
  const { t } = useModuleTranslation(posCatalog);

  const optionalMutation = useMutation({
    mutationFn: async (voucher: Voucher) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const response = await apiRequest("PATCH", `/api/vouchers/${voucher.id}/optional`, { optional: true });
      if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw new Error(error.message || "Could not make this POS sale optional");
      }
      return voucher;
    },
    onSuccess: (voucher) => {
      void queryClient.invalidateQueries({ queryKey: [API.vouchers.root.path] });
      void queryClient.invalidateQueries({ queryKey: ["/api/vouchers/optional"] });
      void queryClient.invalidateQueries({ queryKey: [API.daybook.root.path] });
      void queryClient.invalidateQueries({ queryKey: ["/api/inventory-by-location"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/location-summary"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/pos"] });
      setOptionalVoucher(null);
      setSelectedVoucher(null);
      toast({
        title: t("pos.usePOSDaybookState.posSaleMadeOptional"),
        description: t("pos.usePOSDaybookState.saleIsNowOptionalItsInventory", {
          voucherNumber: String(voucher.voucherNumber),
        }),
      });
    },
    onError: (error: Error) => {
      toast({
        title: t("pos.usePOSDaybookState.posOptionalChangeFailed"),
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const salesOnly = filteredVouchers.filter((voucher) => voucher.voucherType === "Sales" && !voucher.optional);
  const transfersOnly = filteredVouchers.filter((voucher) => voucher.voucherType !== "Sales");
  const totalSales = salesOnly.reduce((sum, voucher) => sum + Number(voucher.totalAmount || 0), 0);

  const subtitle =
    periodFilter.fromDate === periodFilter.toDate
      ? `Sales transactions - ${formatDisplayDate(new Date(`${periodFilter.fromDate}T00:00:00`))}`
      : `Sales transactions - ${formatDisplayDate(new Date(`${periodFilter.fromDate}T00:00:00`))} to ${formatDisplayDate(new Date(`${periodFilter.toDate}T00:00:00`))}`;

  const kindLabels = { all: "All Types", sales: "Sales", transfers: "Transfers" } as const;
  const searchTerm = transactionSearch.trim();
  const clearAllFilters = () => {
    resetFilters();
    setTransactionSearch("");
    setTransactionKind("all");
  };
  const kpiValue = (value: string) => (isLoading ? <Skeleton className="h-7 w-24" /> : value);
  const showState = isLoadingUser || isLoading || isError || searchedVouchers.length === 0;
  return {
    clearAllFilters,
    kindLabels,
    kpiValue,
    optionalMutation,
    salesOnly,
    searchTerm,
    showState,
    subtitle,
    totalSales,
    transfersOnly,
  };
}
