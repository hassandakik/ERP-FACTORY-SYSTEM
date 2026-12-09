import { scopedHistoryViewState } from "@/hooks/use-history-view-state";
// Extracted from ./DaybookFiltersModel.ts
import { useState, useEffect, useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { useCompany } from "@/contexts/CompanyContext";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { useDaybookTab } from "@/components/daybook/useDaybookTab";
import { useDaybookDayKeys } from "@/components/daybook/useDaybookDayKeys";
import { companyDataKey, frontendQueryPolicies } from "@/lib/frontendDataArchitecture";
import { useToast } from "@/hooks/use-toast";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { format, addDays } from "date-fns";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { useDateJump } from "@/hooks/use-date-jump";
import { erpPageAccessQueryOptions } from "@/app/erpAccessQuery";
import type {
  LedgerAccount,
  BankAccount,
  Supplier,
  Employee,
  FixedAsset,
  Voucher,
  DaybookPurchaseOrderData,
  DaybookUser,
} from "./daybook/types";
import { loadDaybookState } from "./daybook/state";
import { useDaybookFilterState } from "./daybook/useDaybookFilterState";
import { API } from "@/lib/api/endpoints";

const useView = scopedHistoryViewState("daybook");

export function useDaybookFiltersState(
  user: { user: { user: { user?: DaybookUser | null }["user"] }["user"] }["user"]
) {
  const { toast } = useToast();
  const { selectedCompany } = useCompany();
  const recordChanges = useExistingRecordChangeAccess();
  const routineAccountingViewFiltered = selectedCompany?.id === 8 && (user?.currentRole ?? user?.role) !== "Developer";
  const vouchersBase: "/properties/vouchers" | "/vouchers" =
    selectedCompany?.companyType === "properties" ? "/properties/vouchers" : "/vouchers";
  const { formatDisplayDate, formatDisplayTime } = useDateFormat();
  const { formatHistoricalBaseAmount: formatAmount, formatTransactionAmount } = useCurrencyContext();
  const [, navigate] = useLocation();
  const { data: myErpPages } = useQuery<{ hiddenErpCostFields?: string[] }>({
    ...erpPageAccessQueryOptions(selectedCompany?.id, true),
  });
  const hiddenErpCosts = myErpPages?.hiddenErpCostFields ?? [];
  const hideAmounts = hiddenErpCosts.includes("daybook_amounts");
  const [activeDaybookTab, setActiveDaybookTab] = useDaybookTab();
  const [isExportingReport, setIsExportingReport] = useState(false);
  const {
    periodFilter,
    filters,
    voucherPage,
    setVoucherPage,
    setPeriodFilter,
    setFilters,
    resetFilters: resetDaybookFilters,
    hasActiveFilters: hasActiveDaybookFilters,
  } = useDaybookFilterState(selectedCompany?.id, selectedCompany?.companyType === "properties");
  useDateJump((date) => setPeriodFilter({ fromDate: date, toDate: date, preset: "custom" }));
  const shiftDay = useCallback(
    (delta: number) => {
      const fmt = "yyyy-MM-dd";
      setPeriodFilter((prev) => ({
        fromDate: format(addDays(new Date(prev.fromDate + "T00:00:00"), delta), fmt),
        toDate: format(addDays(new Date(prev.toDate + "T00:00:00"), delta), fmt),
        preset: "custom",
      }));
    },
    [setPeriodFilter]
  );

  useDaybookDayKeys(shiftDay);
  const [viewDialogOpen, setViewDialogOpen] = useState(false);
  const [selectedVoucher, setSelectedVoucher] = useState<Voucher | null>(null);
  const [selectedDialogRow, setSelectedDialogRow] = useState<number | null>(null);
  const [viewProfitFilter, setViewProfitFilter] = useState<"all" | "gain" | "loss" | "even">("all");

  useEffect(() => {
    if (!viewDialogOpen) return;
    const handler = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      const key = e.key.toLowerCase();
      if (key === "g") {
        e.preventDefault();
        setViewProfitFilter("gain");
      } else if (key === "l") {
        e.preventDefault();
        setViewProfitFilter("loss");
      } else if (key === "e") {
        e.preventDefault();
        setViewProfitFilter("even");
      } else if (key === "a") {
        e.preventDefault();
        setViewProfitFilter("all");
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [viewDialogOpen]);

  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [voucherToEdit, setVoucherToEdit] = useState<Voucher | null>(null);
  const [editFormInitialized, setEditFormInitialized] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [voucherToDelete, setVoucherToDelete] = useState<Voucher | null>(null);
  const [selectedRowId, setSelectedRowId] = useView<string | null>("selectedRowId", null);
  const [hiddenRowIds, setHiddenRowIds] = useView("hiddenRowIds", new Set<string>());
  const [showHidden, setShowHidden] = useView("showHidden", false);
  const DAYBOOK_PAGE_SIZE = 200;
  const VOUCHER_PAGE_SIZE = 100;
  const [daybookRowLimit, setDaybookRowLimit] = useView("daybookRowLimit", DAYBOOK_PAGE_SIZE);
  const [viewMode, setViewMode] = useView("viewMode", () => loadDaybookState()?.viewMode ?? "detailed");
  const [expandedVoucherId, setExpandedVoucherId] = useView<number | null>("expandedVoucherId", null);
  const [expandedCondensedGroups, setExpandedCondensedGroups] = useView("expandedCondensedGroups", new Set<string>());
  const [headerFilterQuery, setHeaderFilterQuery] = useView("headerFilterQuery", "");

  const { data: ledgerAccounts = [] } = useQuery<LedgerAccount[]>({
    queryKey: companyDataKey(API.ledgerAccounts.list.path, selectedCompany?.id),
    enabled: !!selectedCompany,
    ...frontendQueryPolicies.reference,
  });
  const { data: bankAccounts = [] } = useQuery<BankAccount[]>({
    queryKey: companyDataKey(API.bankAccounts.list.path, selectedCompany?.id),
    enabled: !!selectedCompany,
    ...frontendQueryPolicies.reference,
  });
  const { data: suppliers = [] } = useQuery<Supplier[]>({
    queryKey: companyDataKey(API.suppliers.list.path, selectedCompany?.id),
    enabled: !!selectedCompany,
    ...frontendQueryPolicies.reference,
  });
  const { data: employees = [] } = useQuery<Employee[]>({
    queryKey: companyDataKey(API.employees.list.path, selectedCompany?.id),
    enabled: !!selectedCompany,
    ...frontendQueryPolicies.reference,
  });
  const { data: fixedAssets = [] } = useQuery<FixedAsset[]>({
    queryKey: companyDataKey("/api/fixed-assets", selectedCompany?.id),
    enabled: !!selectedCompany,
    ...frontendQueryPolicies.reference,
  });

  useEffect(() => {
    setSelectedVoucher(null);
    setVoucherToEdit(null);
    setViewDialogOpen(false);
    setEditDialogOpen(false);
  }, [selectedCompany?.id]);

  const [purchaseOrderData, setPurchaseOrderData] = useState<DaybookPurchaseOrderData | null>(null);
  const [poSupplierBalance, setPoSupplierBalance] = useState<string | null>(null);
  // Declared here — before any useEffect that references it — to avoid TDZ errors.
  const [balanceRefreshKey, setBalanceRefreshKey] = useState(0);
  return {
    toast,
    selectedCompany,
    recordChanges,
    routineAccountingViewFiltered,
    vouchersBase,
    formatDisplayDate,
    formatDisplayTime,
    formatAmount,
    formatTransactionAmount,
    navigate,
    hideAmounts,
    activeDaybookTab,
    setActiveDaybookTab,
    isExportingReport,
    setIsExportingReport,
    periodFilter,
    filters,
    voucherPage,
    setVoucherPage,
    setPeriodFilter,
    setFilters,
    resetDaybookFilters,
    hasActiveDaybookFilters,
    shiftDay,
    viewDialogOpen,
    setViewDialogOpen,
    selectedVoucher,
    setSelectedVoucher,
    selectedDialogRow,
    setSelectedDialogRow,
    viewProfitFilter,
    setViewProfitFilter,
    editDialogOpen,
    setEditDialogOpen,
    voucherToEdit,
    editFormInitialized,
    setEditFormInitialized,
    deleteDialogOpen,
    setDeleteDialogOpen,
    voucherToDelete,
    setVoucherToDelete,
    selectedRowId,
    setSelectedRowId,
    hiddenRowIds,
    setHiddenRowIds,
    showHidden,
    setShowHidden,
    DAYBOOK_PAGE_SIZE,
    VOUCHER_PAGE_SIZE,
    daybookRowLimit,
    setDaybookRowLimit,
    viewMode,
    setViewMode,
    expandedVoucherId,
    setExpandedVoucherId,
    expandedCondensedGroups,
    setExpandedCondensedGroups,
    headerFilterQuery,
    setHeaderFilterQuery,
    ledgerAccounts,
    bankAccounts,
    suppliers,
    employees,
    fixedAssets,
    purchaseOrderData,
    setPurchaseOrderData,
    poSupplierBalance,
    setPoSupplierBalance,
    balanceRefreshKey,
    setBalanceRefreshKey,
  };
}
