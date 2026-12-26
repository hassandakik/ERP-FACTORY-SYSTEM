import { useRecordChangeMutation } from "@/hooks/useRecordChangeMutation";
import { useMemo, useRef } from "react";

import { queryClient } from "@/lib/queryClient";

import type { DashboardCashAccount, PayableAccount } from "./types";
import { useDashboardData, isGloballyHandled, getErrorMessage } from "./useDashboardData";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { dashboardCatalog, dashboardText } from "@/i18n/catalog/dashboard";

/** A payable account is owed while its balance is a credit (negative); money paid in advance is not owed. */
const amountOwed = (balance: number) => Math.max(0, -balance);

export function useDashboard() {
  const { t } = useModuleTranslation(dashboardCatalog);
  const dashboardData = useDashboardData();
  const {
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
  } = dashboardData;

  const removePayableAccountMutation = useRecordChangeMutation({
    mutationFn: async (id: number) => {
      return await modeApiRequest("DELETE", `/api/dashboard-payable-accounts/${id}`);
    },
    onSuccess: () => {
      void queryClient.refetchQueries({
        queryKey: ["/api/dashboard-payable-accounts", selectedCompany?.id],
      });
      toast({ title: t("dashboard.removed"), description: t("dashboard.accountRemoved") });
    },
    onError: (error: unknown) => {
      if (isGloballyHandled(error)) return;
      toast({
        title: t("dashboard.deleteFailed"),
        description: getErrorMessage(error, dashboardText("dashboard.failedToRemovePayable")),
        variant: "destructive",
      });
    },
  });

  const dragCashRef = useRef<number | null>(null);
  const dragPayableRef = useRef<number | null>(null);

  const reorderCashMutation = useRecordChangeMutation({
    mutationFn: async (orderedIds: number[]) => {
      await modeApiRequest("PATCH", "/api/dashboard-cash-accounts/reorder", {
        orderedIds,
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["/api/dashboard-cash-accounts", selectedCompany?.id],
      });
    },
  });

  const reorderPayableMutation = useRecordChangeMutation({
    mutationFn: async (orderedIds: number[]) => {
      await modeApiRequest("PATCH", "/api/dashboard-payable-accounts/reorder", {
        orderedIds,
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["/api/dashboard-payable-accounts", selectedCompany?.id],
      });
    },
  });

  const handleCashDrop = (targetId: number) => {
    const fromId = dragCashRef.current;
    if (isViewer || fromId === null || fromId === targetId) return;
    const ids = displayedCashAccounts.map((d) => d.id);
    const fromIdx = ids.indexOf(fromId);
    const toIdx = ids.indexOf(targetId);
    if (fromIdx === -1 || toIdx === -1) return;
    const reordered = [...ids];
    reordered.splice(fromIdx, 1);
    reordered.splice(toIdx, 0, fromId);
    queryClient.setQueryData(
      ["/api/dashboard-cash-accounts", selectedCompany?.id],
      (old: DashboardCashAccount[] | undefined) => {
        if (!old) return old;
        const lookup = Object.fromEntries(old.map((a) => [a.id, a]));
        return reordered.map((id) => lookup[id]).filter(Boolean);
      }
    );
    reorderCashMutation.mutate(reordered);
    dragCashRef.current = null;
  };

  const handlePayableDrop = (targetId: number) => {
    const fromId = dragPayableRef.current;
    if (isViewer || fromId === null || fromId === targetId) return;
    const paIds = dashboardPayableAccounts.map((d) => d.id);
    const fromIdx = paIds.indexOf(fromId);
    const toIdx = paIds.indexOf(targetId);
    if (fromIdx === -1 || toIdx === -1) return;
    const reordered = [...paIds];
    reordered.splice(fromIdx, 1);
    reordered.splice(toIdx, 0, fromId);
    queryClient.setQueryData(
      ["/api/dashboard-payable-accounts", selectedCompany?.id],
      (old: PayableAccount[] | undefined) => {
        if (!old) return old;
        const lookup = Object.fromEntries(old.map((a) => [a.id, a]));
        return reordered.map((id) => lookup[id]).filter(Boolean);
      }
    );
    reorderPayableMutation.mutate(reordered);
    dragPayableRef.current = null;
  };

  const availableCashAccounts = useMemo(
    () =>
      allAccounts
        .filter((acc) => {
          const alreadyAdded = dashboardCashAccounts.some(
            (dca) => dca.accountType === acc.type && dca.accountId === acc.accountId
          );
          // The server shows ledger and bank balances here, nothing else.
          return ["ledger", "bank"].includes(acc.type) && !alreadyAdded;
        })
        .sort((a, b) => (a.name || "").localeCompare(b.name || "")),
    [allAccounts, dashboardCashAccounts]
  );

  const displayedCashAccounts = dashboardCashAccounts;

  const availablePayableAccounts = useMemo(
    () =>
      allPayableAccounts
        .filter((acc) => !dashboardPayableAccounts.some((dpa) => dpa.accountId === acc.accountId))
        .sort((a, b) => (a.name || "").localeCompare(b.name || "")),
    [allPayableAccounts, dashboardPayableAccounts]
  );

  const totalAvailable = useMemo(
    () =>
      displayedCashAccounts.reduce(
        (s, d) => s + parseFloat(String(d.account.balance || d.account.currentBalance || 0)),
        0
      ),
    [displayedCashAccounts]
  );
  const totalPayable = useMemo(
    () => dashboardPayableAccounts.reduce((s, a) => s + amountOwed(a.balance), 0),
    [dashboardPayableAccounts]
  );
  const netCashPosition = totalAvailable - totalPayable;

  // isError from net-profit: show the rest of the dashboard with an inline warning
  // rather than a blank error screen.  Other queries are unaffected.

  const importCycleBalance = importCycleData?.netImportCycleBalance ?? null;
  const isImportCycleBalanced = importCycleBalance !== null && Math.abs(importCycleBalance) < 1;

  const accountDialogs = { isAddDialogOpen, setIsAddDialogOpen, isAddPayableDialogOpen, setIsAddPayableDialogOpen };
  return {
    selectedCompany,
    formatAmount,
    formatCashAmount,
    appMode,
    modePrefix,
    setLocation,
    isFactoryMode,
    isViewer,
    ...accountDialogs,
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
    cashAccountsError,
    allAccounts,
    dashboardPayableAccounts,
    payableAccountsError,
    addAccountMutation,
    removeAccountMutation,
    addPayableAccountMutation,
    removePayableAccountMutation,
    dragCashRef,
    dragPayableRef,
    handleCashDrop,
    handlePayableDrop,
    availableCashAccounts,
    displayedCashAccounts,
    availablePayableAccounts,
    totalAvailable,
    totalPayable,
    netCashPosition,
    importCycleBalance,
    isImportCycleBalanced,
  };
}
