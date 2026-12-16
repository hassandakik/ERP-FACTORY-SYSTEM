// Extracted from ./useDashboard.ts
import { visibleTabInterval } from "@/lib/queryPolicies";
import { authenticatedUserQueryOptions } from "@/contracts/sessionQueryContracts";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useLocation } from "wouter";
import { useAppMode, useModePrefix } from "@/contexts/AppModeContext";
import { useCompany } from "@/contexts/CompanyContext";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { getApiRequest } from "@/lib/factoryApi";
import { queryClient } from "@/lib/queryClient";
import { selectAccountsArray, type AccountsAllPayload } from "@/lib/accountsAllPayload";
import { useToast } from "@/hooks/use-toast";
import type {
  Account,
  DashboardCashAccount,
  FactoryDashboardKPIs,
  ImportCycleBalanceData,
  PayableAccount,
  ProfitData,
} from "./types";
import { isExistingRecordReadOnlyRole } from "@shared/createOnlyRolePolicy";
import { API } from "@/lib/api/endpoints";
import { getDashboardFinancialStatus } from "./dashboardFinancialStatus";

type GlobalErrorMarker = {
  _handledGlobally?: unknown;
};

export function isGloballyHandled(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "_handledGlobally" in error &&
    Boolean((error as GlobalErrorMarker)._handledGlobally)
  );
}

export function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

export function useDashboardData() {
  const { selectedCompany } = useCompany();
  const { toast } = useToast();
  const { formatAmount, formatCashAmount } = useCurrencyContext();
  const appMode = useAppMode();
  const modePrefix = useModePrefix();
  const modeApiRequest = getApiRequest(appMode);
  const [, setLocation] = useLocation();
  const isFactoryMode = appMode === "factory";
  const { data: viewer } = useQuery(authenticatedUserQueryOptions());
  const isViewer = isExistingRecordReadOnlyRole(viewer?.currentRole ?? viewer?.role);

  const model = useDashboardControls();

  const useErpAdjustments = appMode === "erp" && selectedCompany?.companyType === "erp";
  const {
    data: profitData,
    isLoading: profitLoading,
    isError: profitError,
    refetch: refetchBaseProfit,
  } = useQuery<ProfitData>({
    // The canonical server report includes all financial contributions.
    queryKey: useErpAdjustments
      ? [API.stats.netProfit.path, selectedCompany?.id, "dashboard-canonical-position"]
      : [API.stats.netProfit.path, selectedCompany?.id],
    queryFn: async () => {
      const url = useErpAdjustments ? `${API.stats.netProfit.path}?stockAdjustments=1` : API.stats.netProfit.path;
      const response = await modeApiRequest("GET", url);
      if (!response.ok) throw new Error("Failed to fetch net profit");
      return await response.json();
    },
    enabled: !!selectedCompany,
    ...(useErpAdjustments ? { staleTime: 30_000, refetchOnMount: "always" as const, refetchOnWindowFocus: true } : {}),
  });

  const { incomeStatus, netPositionStatus } = getDashboardFinancialStatus({
    profitLoading,
    profitError,
    hasProfitData: !!profitData,
    gcRequired: false,
    gcPending: false,
    gcAmount: undefined,
  });
  const isLoading = netPositionStatus === "loading";
  const isError = netPositionStatus === "unavailable";
  const refetchProfit = refetchBaseProfit;

  const {
    data: importCycleData,
    isError: importCycleIsError,
    isLoading: importCycleIsLoading,
  } = useQuery<ImportCycleBalanceData>({
    queryKey: ["/api/stats/import-cycle-balance", selectedCompany?.id, appMode],
    queryFn: async () => {
      const response = await modeApiRequest("GET", "/api/stats/import-cycle-balance");
      if (!response.ok) throw new Error("Failed to fetch import cycle balance");
      return await response.json();
    },
    enabled: !!selectedCompany,
    retry: 1,
  });

  const { data: factoryKPIs } = useQuery<FactoryDashboardKPIs>({
    queryKey: ["/api/factory/dashboard-kpis", selectedCompany?.id],
    queryFn: async () => {
      const res = await modeApiRequest("GET", "/api/factory/dashboard-kpis");
      if (!res.ok) throw new Error("Failed to fetch factory KPIs");
      return res.json();
    },
    enabled: !!selectedCompany && isFactoryMode,
    refetchInterval: visibleTabInterval(5 * 60_000), // 5 min — KPIs don't need sub-minute freshness; was 60 s causing steady background load on Android
  });

  const { data: dashboardCashAccounts = [], error: cashAccountsError } = useQuery<DashboardCashAccount[]>({
    queryKey: ["/api/dashboard-cash-accounts", selectedCompany?.id],
    enabled: !!selectedCompany,
    staleTime: 30 * 1000,
    refetchInterval: visibleTabInterval(5 * 60_000),
  });

  // Keep the shared /api/accounts/all cache in its server envelope shape and
  // normalize only for this observer. Other screens use the exact same query
  // key and may already have cached either the envelope or a legacy bare array.
  const { data: allAccounts = [] } = useDashboardQuery(selectedCompany, modeApiRequest);

  // Use the dedicated ledger-only endpoint — returns a plain array, no extraction needed.
  const { data: allPayableAccounts = [] } = useQuery<PayableAccount[]>({
    queryKey: ["/api/accounts/all-ledger", selectedCompany?.id],
    enabled: !!selectedCompany,
  });

  const { data: dashboardPayableAccounts = [], error: payableAccountsError } = useQuery<PayableAccount[]>({
    queryKey: ["/api/dashboard-payable-accounts", selectedCompany?.id],
    enabled: !!selectedCompany,
    staleTime: 30 * 1000,
    refetchInterval: visibleTabInterval(5 * 60_000),
  });

  const addAccountMutation = useMutation({
    mutationFn: async (data: { accountType: string; accountId: number }) => {
      return await modeApiRequest("POST", "/api/dashboard-cash-accounts", data);
    },
    onSuccess: () => {
      void queryClient.refetchQueries({
        queryKey: ["/api/dashboard-cash-accounts", selectedCompany?.id],
      });
      model.setIsAddDialogOpen(false);
      model.setSelectedAccountId(0);
      toast({ title: "Added", description: "Account added to dashboard" });
    },
    onError: (error: unknown) => {
      if (isGloballyHandled(error)) return;
      toast({
        title: "Save failed",
        description: getErrorMessage(error, "Failed to add account"),
        variant: "destructive",
      });
    },
  });

  const removeAccountMutation = useMutation({
    mutationFn: async (id: number) => {
      return await modeApiRequest("DELETE", `/api/dashboard-cash-accounts/${id}`);
    },
    onSuccess: () => {
      void queryClient.refetchQueries({
        queryKey: ["/api/dashboard-cash-accounts", selectedCompany?.id],
      });
      toast({
        title: "Removed",
        description: "Account removed from dashboard",
      });
    },
    onError: (error: unknown) => {
      if (isGloballyHandled(error)) return;
      toast({
        title: "Delete failed",
        description: getErrorMessage(error, "Failed to remove account"),
        variant: "destructive",
      });
    },
  });

  const addPayableAccountMutation = useMutation({
    mutationFn: async (data: { accountId: number }) => {
      return await modeApiRequest("POST", "/api/dashboard-payable-accounts", data);
    },
    onSuccess: () => {
      void queryClient.refetchQueries({
        queryKey: ["/api/dashboard-payable-accounts", selectedCompany?.id],
      });
      model.setIsAddPayableDialogOpen(false);
      model.setSelectedPayableAccountId(0);
      toast({
        title: "Added",
        description: "Payable account added to dashboard",
      });
    },
    onError: (error: unknown) => {
      if (isGloballyHandled(error)) return;
      toast({
        title: "Save failed",
        description: getErrorMessage(error, "Failed to add payable account"),
        variant: "destructive",
      });
    },
  });
  const modeContext = { selectedCompany, appMode, modePrefix, modeApiRequest, isFactoryMode, isViewer };
  return {
    ...modeContext,
    toast,
    formatAmount,
    formatCashAmount,
    setLocation,
    isAddDialogOpen: model.isAddDialogOpen,
    setIsAddDialogOpen: model.setIsAddDialogOpen,
    isAddPayableDialogOpen: model.isAddPayableDialogOpen,
    setIsAddPayableDialogOpen: model.setIsAddPayableDialogOpen,
    selectedAccountId: model.selectedAccountId,
    setSelectedAccountId: model.setSelectedAccountId,
    selectedPayableAccountId: model.selectedPayableAccountId,
    setSelectedPayableAccountId: model.setSelectedPayableAccountId,
    payableComboboxOpen: model.payableComboboxOpen,
    setPayableComboboxOpen: model.setPayableComboboxOpen,
    cashComboboxOpen: model.cashComboboxOpen,
    setCashComboboxOpen: model.setCashComboboxOpen,
    balesExpanded: model.balesExpanded,
    setBalesExpanded: model.setBalesExpanded,
    categoriesExpanded: model.categoriesExpanded,
    setCategoriesExpanded: model.setCategoriesExpanded,
    importCycleExpanded: model.importCycleExpanded,
    setImportCycleExpanded: model.setImportCycleExpanded,
    profitData,
    incomeStatus,
    isLoading,
    isError,
    refetchProfit,
    importCycleData,
    importCycleIsError,
    importCycleIsLoading,
    factoryKPIs,
    dashboardCashAccounts,
    cashAccountsError,
    allAccounts,
    allPayableAccounts,
    dashboardPayableAccounts,
    payableAccountsError,
    addAccountMutation,
    removeAccountMutation,
    addPayableAccountMutation,
  };
}

function useDashboardQuery(
  selectedCompany: ReturnType<typeof useCompany>["selectedCompany"],
  modeApiRequest: import("../../lib/factoryApiHelpers").RequestDelegate
) {
  return useQuery<AccountsAllPayload<Account>, Error, Account[]>({
    queryKey: [API.accounts.all.path, selectedCompany?.id],
    queryFn: async () => {
      const response = await modeApiRequest("GET", API.accounts.all.path);
      if (!response.ok) throw new Error("Failed to fetch accounts");
      return (await response.json()) as AccountsAllPayload<Account>;
    },
    select: selectAccountsArray,
    enabled: !!selectedCompany,
  });
}

function useDashboardControls() {
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [isAddPayableDialogOpen, setIsAddPayableDialogOpen] = useState(false);
  const [selectedAccountId, setSelectedAccountId] = useState<number>(0);
  const [selectedPayableAccountId, setSelectedPayableAccountId] = useState<number>(0);
  const [payableComboboxOpen, setPayableComboboxOpen] = useState(false);
  const [cashComboboxOpen, setCashComboboxOpen] = useState(false);
  const [balesExpanded, setBalesExpanded] = useState(false);
  const [categoriesExpanded, setCategoriesExpanded] = useState(false);
  const [importCycleExpanded, setImportCycleExpanded] = useState(false);
  return {
    isAddDialogOpen,
    setIsAddDialogOpen,
    isAddPayableDialogOpen,
    setIsAddPayableDialogOpen,
    selectedAccountId,
    setSelectedAccountId,
    selectedPayableAccountId,
    setSelectedPayableAccountId,
    payableComboboxOpen,
    setPayableComboboxOpen,
    cashComboboxOpen,
    setCashComboboxOpen,
    balesExpanded,
    setBalesExpanded,
    categoriesExpanded,
    setCategoriesExpanded,
    importCycleExpanded,
    setImportCycleExpanded,
  };
}
