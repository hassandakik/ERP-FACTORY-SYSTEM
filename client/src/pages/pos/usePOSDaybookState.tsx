// Extracted from ./POSDaybook.tsx to keep that module under the source-size cap.
import { saveErrorToast } from "@/lib/saveErrorToast";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Skeleton } from "@/components/ui/skeleton";
import type { Voucher } from "./posdaybook/types";
import { usePOSDaybookViewState } from "./usePOSDaybookViewState";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog, posText } from "@/i18n/catalog/pos";
import { type ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";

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
    mutationFn: async (voucher: Voucher) => makeVoucherOptional(recordChanges, voucher),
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
          voucherNumber: voucher.voucherNumber,
        }),
      });
    },
    onError: saveErrorToast(toast, { title: t("pos.usePOSDaybookState.posOptionalChangeFailed") }),
  });

  const salesOnly = filteredVouchers.filter((voucher) => voucher.voucherType === "Sales" && !voucher.optional);
  const transfersOnly = filteredVouchers.filter((voucher) => voucher.voucherType !== "Sales");
  const totalSales = salesOnly.reduce((sum, voucher) => sum + Number(voucher.totalAmount || 0), 0);

  const subtitle =
    periodFilter.fromDate === periodFilter.toDate
      ? t("pos.salesTransactions", { value: formatDisplayDate(new Date(`${periodFilter.fromDate}T00:00:00`)) })
      : t("pos.salesTransactionsTo", {
          value: formatDisplayDate(new Date(`${periodFilter.fromDate}T00:00:00`)),
          value2: formatDisplayDate(new Date(`${periodFilter.toDate}T00:00:00`)),
        });

  const kindLabels = { all: t("pos.allTypes"), sales: t("pos.sales"), transfers: t("pos.transfers") } as const;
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

async function makeVoucherOptional(recordChanges: ExistingRecordChangeAccess, voucher: Voucher) {
  if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
  const response = await apiRequest("PATCH", `/api/vouchers/${voucher.id}/optional`, { optional: true });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.message || posText("pos.couldNotMakeThis"));
  }
  return voucher;
}
