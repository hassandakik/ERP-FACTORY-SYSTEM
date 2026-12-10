// Extracted from ./POSDaybook.tsx to keep that module under the source-size cap.
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { format, isValid, parseISO } from "date-fns";
import { useChristmasMode } from "@/hooks/useChristmasMode";
import { defineLoadedTableColumns, useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import { assertCompanyReadSnapshot, captureCompanyReadSnapshot, companyReadAbortError } from "@/lib/companyCacheScope";
import { useClientTablePagination } from "@/hooks/use-client-table-pagination";
import { getDefaultPeriodValue, type PeriodFilterValue } from "@/components/ui/period-filter";
import { useCompany } from "@/contexts/CompanyContext";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { useToast } from "@/hooks/use-toast";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { usePaginatedFilterState } from "@/hooks/use-paginated-filter-state";
import { sendInvoicePdfWithRetry } from "./utils/posPrintHelpers";
import type { AuthMe } from "@shared/apiTypes";
import type { Voucher, VoucherWithItems } from "./posdaybook/types";

import {
  posDaybookFields,
  posDaybookKinds,
  posDaybookLabels,
  posDaybookValues,
  readCompletePosDaybook,
} from "./posdaybook/daybookHeaders";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

const POS_DAYBOOK_PAGE_SIZE = 100;
const headerColumns = defineLoadedTableColumns(posDaybookFields, posDaybookLabels, posDaybookKinds, posDaybookValues);
const emptyVouchers: Voucher[] = [];

export function usePOSDaybookViewState() {
  const { t } = useModuleTranslation(posCatalog);

  const { formatDisplayDate } = useDateFormat();
  const { formatCashAmount } = useCurrencyContext();
  const { selectedCompany } = useCompany();
  const { toast } = useToast();
  const recordChanges = useExistingRecordChangeAccess();
  const [, navigate] = useLocation();

  const [selectedVoucher, setSelectedVoucher] = useState<Voucher | null>(null);
  const [optionalVoucher, setOptionalVoucher] = useState<Voucher | null>(null);
  const [hiddenRowIds, setHiddenRowIds] = useState<Set<number>>(new Set());
  const [transactionSearch, setTransactionSearch] = useState("");
  const [transactionKind, setTransactionKind] = useState<"all" | "sales" | "transfers">("all");
  const { settingQuery: christmasSetting } = useChristmasMode();

  const urlParams = new URLSearchParams(window.location.search);
  const dateParam = urlParams.get("date");
  const voucherIdParam = urlParams.get("voucherId");

  const initialPeriod = (): PeriodFilterValue => {
    if (dateParam) {
      const parsed = parseISO(dateParam);
      if (isValid(parsed)) {
        const day = format(parsed, "yyyy-MM-dd");
        return { fromDate: day, toDate: day, preset: "custom" };
      }
    }
    return getDefaultPeriodValue("today");
  };

  const {
    filters: { periodFilter, showHidden },
    setFilter,
    resetFilters,
    hasActiveFilters,
  } = usePaginatedFilterState<{ periodFilter: PeriodFilterValue; showHidden: boolean }>({
    createInitialFilters: () => ({ periodFilter: initialPeriod(), showHidden: false }),
    storageKey: !dateParam && selectedCompany?.id ? `erp-pos-daybook-filters-v1:${selectedCompany.id}` : undefined,
  });

  const { data: currentUser, isLoading: isLoadingUser } = useQuery<AuthMe>({
    queryKey: [API.auth.me.path],
  });

  const companyId = selectedCompany?.id;
  const readScope = JSON.stringify([currentUser?.id, currentUser?.role, currentUser?.currentRole, companyId]);
  const isAdminOrOwner = ["Admin", "Owner", "Developer"].includes(currentUser?.role ?? "");
  const isPOS = hasRolePermission(currentUser?.role, "pos.terminal");
  const daybookEditDays = Number(currentUser?.daybookEditDays || 0);
  const canEditDaybook = isAdminOrOwner || daybookEditDays > 0;
  const canSeeProfitCost = isAdminOrOwner;

  const { data: myLocations = [] } = useQuery<{ id: number; name: string }[]>({
    queryKey: ["/api/my-locations", readScope],
    enabled: isPOS && companyId !== undefined,
  });
  const assignedLocationIds = useMemo(() => new Set(myLocations.map((location) => location.id)), [myLocations]);

  const {
    data: vouchers = emptyVouchers,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery<Voucher[]>({
    queryKey: [API.vouchers.root.path, companyId, periodFilter.fromDate, periodFilter.toDate, readScope],
    queryFn: async ({ signal }) => {
      const snapshot = captureCompanyReadSnapshot();
      if (snapshot.companyId !== companyId) throw companyReadAbortError();
      assertCompanyReadSnapshot(snapshot);
      const params = new URLSearchParams({
        startDate: periodFilter.fromDate,
        endDate: periodFilter.toDate,
      });
      const response = await fetch(`/api/vouchers?${params.toString()}`, { credentials: "include", signal });
      if (!response.ok) throw new Error("Failed to load POS transactions");
      const body: unknown = await response.json();
      assertCompanyReadSnapshot(snapshot);
      return readCompletePosDaybook(body);
    },
    enabled: !!currentUser && companyId !== undefined,
  });

  const filteredVouchers = useMemo(
    () =>
      vouchers
        .filter((voucher) => {
          const isSupportedType = ["Sales", "Stock Transfer", "StockTransfer", "Transfer"].includes(
            voucher.voucherType
          );
          if (!isSupportedType || voucher.optional) return false;
          if (!isPOS) return true;
          // The server already validates each transfer's source/destination
          // stock legs and selects an assigned display location. Do not hide
          // receiving transfers merely because their voucher header is elsewhere.
          if (voucher.voucherType !== "Sales") return true;
          return assignedLocationIds.has(voucher.locationId);
        })
        .sort((a, b) => {
          const dateComparison = b.voucherDate.localeCompare(a.voucherDate);
          return dateComparison || b.voucherNumber.localeCompare(a.voucherNumber);
        }),
    [assignedLocationIds, isPOS, vouchers]
  );

  const visibleVouchers = useMemo(
    () => (showHidden ? filteredVouchers : filteredVouchers.filter((voucher) => !hiddenRowIds.has(voucher.id))),
    [showHidden, filteredVouchers, hiddenRowIds]
  );

  // Keep summary totals tied to the selected date, not the text/type table search.
  const searchedVouchers = useMemo(
    () =>
      visibleVouchers.filter((voucher) => {
        const matchesKind =
          transactionKind === "all" ||
          (transactionKind === "sales" ? voucher.voucherType === "Sales" : voucher.voucherType !== "Sales");
        const term = transactionSearch.trim().toLocaleLowerCase();
        const matchesSearch =
          !term ||
          [voucher.voucherNumber, voucher.voucherType, voucher.locationName, voucher.description].some((value) =>
            String(value ?? "")
              .toLocaleLowerCase()
              .includes(term)
          );
        return matchesKind && matchesSearch;
      }),
    [visibleVouchers, transactionKind, transactionSearch]
  );
  const resetHeaderPage: () => void = () => pagination.resetPage();
  const headerScope = JSON.stringify([
    readScope,
    periodFilter.fromDate,
    periodFilter.toDate,
    showHidden,
    [...assignedLocationIds].sort((a, b) => a - b),
  ]);
  const headerMenus = useLoadedTableColumnMenus(
    searchedVouchers,
    headerColumns,
    headerScope,
    "pos-daybook-header",
    resetHeaderPage
  );
  const columnVouchers = headerMenus.filteredRows;
  const pagination = useClientTablePagination(columnVouchers.length, POS_DAYBOOK_PAGE_SIZE);
  const { resetPage } = pagination;
  useEffect(() => {
    resetPage();
  }, [
    resetPage,
    periodFilter.fromDate,
    periodFilter.toDate,
    transactionKind,
    transactionSearch,
    showHidden,
    headerScope,
  ]);

  const { data: voucherDetails, isLoading: detailsLoading } = useQuery<VoucherWithItems>({
    queryKey: selectedVoucher ? [`/api/vouchers/${selectedVoucher.id}`] : ["pos-daybook-no-selection"],
    enabled: Boolean(selectedVoucher),
  });

  useEffect(() => {
    if (!voucherIdParam || vouchers.length === 0 || selectedVoucher) return;
    const id = Number(voucherIdParam);
    const match = filteredVouchers.find((voucher) => voucher.id === id);
    const params = new URLSearchParams(window.location.search);
    params.delete("voucherId");
    window.history.replaceState({}, "", `${window.location.pathname}${params.toString() ? `?${params}` : ""}`);
    if (match) setSelectedVoucher(match);
  }, [filteredVouchers, selectedVoucher, voucherIdParam, vouchers.length]);

  const whatsappMutation = useMutation({
    mutationFn: async (voucher: Voucher) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const result = await sendInvoicePdfWithRetry(voucher.id, voucher.locationId, {
        maxAttempts: 3,
      });
      if (!result.ok) throw new Error(result.message);
      return voucher;
    },
    onSuccess: (voucher) => {
      toast({
        title: t("pos.usePOSDaybookViewState.sentOnWhatsapp"),
        description: t("pos.usePOSDaybookViewState.receiptWasResentSuccessfully", {
          voucherNumber: String(voucher.voucherNumber),
        }),
      });
    },
    onError: (error: Error) => {
      toast({
        title: t("pos.usePOSDaybookViewState.whatsappSendFailed"),
        description: error.message,
        variant: "destructive",
      });
    },
  });
  return {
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
  };
}
