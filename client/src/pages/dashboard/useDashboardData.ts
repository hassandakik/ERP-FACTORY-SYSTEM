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
import { GC_LSHI_MOVEMENT_COMPANY_ID } from "@shared/gcLshiMovement";
import { useGcLshiMovement } from "../netprofitdetails/GcLshiMovementRow";
import { getErpNetPositionAdjustments } from "../netprofitdetails/erpNetPositionAdjustments";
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
  const { formatHistoricalBaseAmount: formatAmount, formatCashAmount } = useCurrencyContext();
  const appMode = useAppMode();
  const modePrefix = useModePrefix();
  const modeApiRequest = getApiRequest(appMode);
  const [, setLocation] = useLocation();
  const isFactoryMode = appMode === "factory";
  const { data: viewer } = useQuery(authenticatedUserQueryOptions());
  const isViewer = isExistingRecordReadOnlyRole(viewer?.currentRole ?? viewer?.role);

  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [isAddPayableDialogOpen, setIsAddPayableDialogOpen] = useState(false);
  const [selectedAccountId, setSelectedAccountId] = useState<number>(0);
  const [selectedPayableAccountId, setSelectedPayableAccountId] = useState<number>(0);
  const [payableComboboxOpen, setPayableComboboxOpen] = useState(false);
  const [cashComboboxOpen, setCashComboboxOpen] = useState(false);
  const [balesExpanded, setBalesExpanded] = useState(false);
  const [categoriesExpanded, setCategoriesExpanded] = useState(false);
  const [importCycleExpanded, setImportCycleExpanded] = useState(false);

  const useErpAdjustments = appMode === "erp" && selectedCompany?.companyType === "erp";
  const gcMovement = useGcLshiMovement(
    selectedCompany?.id,
    useErpAdjustments && selectedCompany?.id === GC_LSHI_MOVEMENT_COMPANY_ID
  );
  const {
    data: rawProfitData,
    isLoading: profitLoading,
    isError: profitError,
    refetch: refetchBaseProfit,
  } = useQuery<ProfitData>({
    // Keep the report with adjustment data separate from old unadjusted cached responses.
    queryKey: useErpAdjustments
      ? ["/api/stats/net-profit", selectedCompany?.id, "dashboard-adjustments"]
      : ["/api/stats/net-profit", selectedCompany?.id],
    queryFn: async () => {
      const url = useErpAdjustments ? "/api/stats/net-profit?stockAdjustments=1" : "/api/stats/net-profit";
      const response = await modeApiRequest("GET", url);
      if (!response.ok) throw new Error("Failed to fetch net profit");
      return await response.json();
    },
    enabled: !!selectedCompany,
    ...(useErpAdjustments ? { staleTime: 30_000, refetchOnMount: "always" as const, refetchOnWindowFocus: true } : {}),
  });

  const adjustment = useErpAdjustments && rawProfitData
    ? getErpNetPositionAdjustments(rawProfitData, gcMovement.result?.netPayableUsd)
    : undefined;
  const profitData = rawProfitData && adjustment ? {
    ...rawProfitData,
    onUsTotal: adjustment.onUsTotal,
    netPosition: adjustment.netPos,
    netPositionLabel: adjustment.netPositionLabel,
    onUs: {
      ...rawProfitData.onUs,
      total: adjustment.onUsTotal,
      breakdown: [...rawProfitData.onUs.breakdown, ...adjustment.rows],
      accounts: [...rawProfitData.onUs.accounts, ...adjustment.rows],
    },
  } : rawProfitData;
  const { incomeStatus, netPositionStatus } = getDashboardFinancialStatus({
    profitLoading,
    profitError,
    hasProfitData: !!rawProfitData,
    gcRequired: gcMovement.visible,
    gcPending: gcMovement.isPending,
    gcAmount: gcMovement.result?.netPayableUsd,
  });
  const isLoading = netPositionStatus === "loading";
  const isError = netPositionStatus === "unavailable";
  const refetchProfit = () => {
    void gcMovement.refetch();
    return refetchBaseProfit();
  };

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
  const { data: allAccounts = [] } = useQuery<AccountsAllPayload<Account>, Error, Account[]>({
    queryKey: [API.accounts.all.path, selectedCompany?.id],
    queryFn: async () => {
      const response = await modeApiRequest("GET", API.accounts.all.path);
      if (!response.ok) throw new Error("Failed to fetch accounts");
      return (await response.json()) as AccountsAllPayload<Account>;
    },
    select: selectAccountsArray,
    enabled: !!selectedCompany,
  });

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
      queryClient.refetchQueries({
        queryKey: ["/api/dashboard-cash-accounts", selectedCompany?.id],
      });
      setIsAddDialogOpen(false);
      setSelectedAccountId(0);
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
      queryClient.refetchQueries({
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
      queryClient.refetchQueries({
        queryKey: ["/api/dashboard-payable-accounts", selectedCompany?.id],
      });
      setIsAddPayableDialogOpen(false);
      setSelectedPayableAccountId(0);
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
  return {
    selectedCompany,
    toast,
    formatAmount,
    formatCashAmount,
    appMode,
    modePrefix,
    modeApiRequest,
    setLocation,
    isFactoryMode,
    isViewer,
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
