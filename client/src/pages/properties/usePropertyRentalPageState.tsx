// Extracted from ./PropertyRentalPage.tsx to keep that module under the source-size cap.
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { ClientErrorLike } from "@/lib/clientError";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { rentalSectionHref } from "@/pages/properties/config/rentalSections";
import { useErpPhoneLayout } from "@/hooks/use-erp-phone-layout";
import { authenticatedUserQueryOptions } from "@/contracts/sessionQueryContracts";
import type { Props, Unit } from "./property-rental/types";
import { formatMoneyDisplay } from "@/lib/moneyDisplay";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { isLocalRentalDisplay, rentalDisplayTotals } from "./property-rental/rentalDisplayCurrency";
import { PropertyRentalPhoneHeaderActions } from "./PropertyRentalPhoneHeaderActions";
import { PropertyRentalHeaderActions } from "./PropertyRentalHeaderActions";
import { usePropertyRentalPageUiState } from "./usePropertyRentalPageUiState";
import { usePropertyRentalOverview } from "./usePropertyRentalOverview";
import { usePropertyRentalUnitSelection } from "./usePropertyRentalUnitSelection";

/** Where the completed historical reconciliation disagrees with the account balances or the unit guarantees. */
function reconciliationMismatches(
  reconciled: ReturnType<typeof usePropertyRentalPageUiState>["historyReconciliation"],
  contractTotalsAreUsd: boolean,
  totalGuarantee: number
) {
  const historicalAccountMismatch =
    !!reconciled &&
    reconciled.reconciled !== null &&
    reconciled.difference !== null &&
    Math.abs(reconciled.difference) > 1;
  const guaranteeLedgerMismatch =
    contractTotalsAreUsd &&
    reconciled?.depositBalance != null &&
    Math.abs(reconciled.depositBalance - Math.round(totalGuarantee * 100)) > 1;
  return { historicalAccountMismatch, guaranteeLedgerMismatch };
}

export function usePropertyRentalPageState({ rentalModule, unitType, testIdPrefix }: Props) {
  const uiState = usePropertyRentalPageUiState(rentalModule, unitType);
  const {
    selectedCompany,
    apiBase,
    isPropertiesRental,
    toast,
    navigate,
    openUnitId,
    setOpenUnitId,
    createUnitOpen,
    setCreateUnitOpen,
    confirmDeleteUnitId,
    setConfirmDeleteUnitId,
    renameGroup,
    setRenameGroup,
    newGroupName,
    setNewGroupName,
    historyReconciliation,
    setHistoryReconciliation,
    units,
    unitsQuery,
    isLoading,
    showHistoricalPaid,
    historicalPayments,
    historicalLoading,
    historicalError,
    cashAccounts,
  } = uiState;

  const overview = usePropertyRentalOverview(
    { units, selectedCompany, showHistoricalPaid, historicalLoading, historicalError, historyReconciliation },
    rentalModule,
    unitType
  );
  const {
    grouped: allGroups,
    totals: nativeTotals,
    usesRentExpensePaidBasis,
    contractTotalsAreUsd,
    reconciledAccountTotalsReady,
    guaranteeReady,
    summaryPaid,
    summaryGuarantee,
    paidLabel,
    paidFigure,
  } = overview;
  const currencyState = useCurrencyContext();
  const localCurrencyView = isLocalRentalDisplay(currencyState);
  const convertedTotals = localCurrencyView ? rentalDisplayTotals(units, currencyState) : null;
  const totals = convertedTotals ?? nativeTotals;
  const contractTotalsAvailable = localCurrencyView ? convertedTotals !== null : contractTotalsAreUsd;
  const ledgerUsdMoney = (amount: number) => formatMoneyDisplay(amount, { currency: "USD" });
  const summaryMoney = (amount: number) =>
    contractTotalsAvailable
      ? formatMoneyDisplay(amount, { currency: localCurrencyView ? currencyState.selectedCurrency : "USD" })
      : "Currency conversion unavailable — see contracts";
  const paidValue =
    localCurrencyView && !showHistoricalPaid && !usesRentExpensePaidBasis
      ? summaryMoney(totals.totalPaid)
      : paidFigure.amount === null
        ? showHistoricalPaid || usesRentExpensePaidBasis
          ? "Unavailable"
          : "Non-USD or unverified currencies — see contracts"
        : formatMoneyDisplay(paidFigure.amount, { currency: paidFigure.currency });
  const guaranteeValue = showHistoricalPaid
    ? guaranteeReady
      ? formatMoneyDisplay(summaryGuarantee, { currency: "USD" })
      : "Unavailable"
    : summaryMoney(totals.totalGuarantee);
  const { historicalAccountMismatch, guaranteeLedgerMismatch } = reconciliationMismatches(
    reconciledAccountTotalsReady ? historyReconciliation : null,
    contractTotalsAreUsd,
    nativeTotals.totalGuarantee
  );

  const runMonthly = useMutation({
    mutationFn: () => apiRequest("POST", apiBase + "/run-monthly"),
    onSuccess: () => {
      toast({ title: "Monthly ledger updated" });
      void queryClient.invalidateQueries({ queryKey: [apiBase + "/units"] });
    },
  });

  // Wave 18 A: the units page no longer posts on load. Due scheduled payments and
  // accruals post from the daily job; Admin/Owner can post them now (same code
  // path, dated by the company's business date, audited).
  const { data: currentUser } = useQuery(authenticatedUserQueryOptions());
  const currentRole = currentUser?.currentRole ?? currentUser?.role ?? "";
  const canPostDue = hasRolePermission(currentRole, "company.privileged");
  const paymentsLogUrl = rentalSectionHref(rentalModule, "payments");
  // Factory Payments Log is an admin page. Do not show a link that the
  // central Factory route guard will immediately reject for other roles.
  const showPaymentsLog = Boolean(
    !isPropertiesRental && (rentalModule !== "FACTORY" || hasRolePermission(currentRole, "system.admin"))
  );
  const postDue = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", apiBase + "/accruals/post-due");
      return (await res.json()) as {
        accrued: number;
        scheduledPaymentsPosted: number;
        scheduledPaymentsFailed: number;
        skipped: unknown[];
      };
    },
    onSuccess: (result) => {
      const hasFailures = result.scheduledPaymentsFailed > 0;
      toast({
        title: hasFailures ? "Some scheduled rent payments failed" : "Due rent posting completed",
        description: `Rows accrued: ${result.accrued}; scheduled payments posted: ${result.scheduledPaymentsPosted}; failed: ${result.scheduledPaymentsFailed}; skipped (closed period): ${result.skipped.length}`,
        variant: hasFailures ? "destructive" : "default",
      });
      void queryClient.invalidateQueries({ queryKey: [apiBase + "/units"] });
      void queryClient.invalidateQueries({ queryKey: [apiBase + "/payments/scheduled"] });
      void queryClient.invalidateQueries({ queryKey: [apiBase + "/payments"] });
    },
    onError: (e: ClientErrorLike) => {
      toast({ title: "Could not post due accruals", description: e.message, variant: "destructive" });
    },
  });

  const deleteUnit = useMutation({
    mutationFn: (id: number) => apiRequest("DELETE", `${apiBase}/units/${id}`),
    onSuccess: () => {
      toast({ title: "Unit deleted" });
      void queryClient.invalidateQueries({ queryKey: [apiBase + "/units"] });
      setConfirmDeleteUnitId(null);
    },
    onError: (e: ClientErrorLike) => {
      toast({ title: "Cannot delete", description: e.message, variant: "destructive" });
      setConfirmDeleteUnitId(null);
    },
  });

  const renameLocationGroup = useMutation({
    mutationFn: ({ unitId, locationGroup }: { unitId: number; locationGroup: string }) =>
      apiRequest("PATCH", `${apiBase}/units/${unitId}`, { renameGroup: true, locationGroup }),
    onSuccess: () => {
      toast({ title: "Location group renamed" });
      void queryClient.invalidateQueries({ queryKey: [apiBase + "/units"] });
      setRenameGroup(null);
    },
    onError: (e: ClientErrorLike) =>
      toast({ title: "Could not rename location group", description: e.message, variant: "destructive" }),
  });

  const editableUnitInGroup = (groupUnits: Unit[]) =>
    groupUnits.find((u) => u.unitType === unitType && !u.isShared && !u.isInternalLeaseProjection);
  const openRenameGroup = (name: string, groupUnits: Unit[]) => {
    const originalUnits = allGroups.find(([group]) => group === name)?.[1] ?? groupUnits;
    const unit = editableUnitInGroup(originalUnits);
    if (!isPropertiesRental || !unit) return;
    setRenameGroup({
      name,
      unitId: unit.id,
      count: originalUnits.filter((u) => u.unitType === unitType && !u.isShared && !u.isInternalLeaseProjection).length,
    });
    setNewGroupName(name);
  };

  const openUnit = units.find((u) => u.id === openUnitId) ?? null;
  const confirmDeleteUnit = confirmDeleteUnitId ? (units.find((u) => u.id === confirmDeleteUnitId) ?? null) : null;

  const {
    grouped,
    unitHeaderFilters,
    contractedUnits,
    selectedContractIds,
    setSelectedContractIds,
    bulkPayOpen,
    setBulkPayOpen,
    selectedUnits,
    toggleSelect,
    toggleSelectAll,
  } = usePropertyRentalUnitSelection({
    units,
    groups: allGroups,
    scope: JSON.stringify([selectedCompany?.id, rentalModule, unitType]),
    // Properties, Factory and ERP: GET {apiBase}/units is the complete company directory.
    canFilter: Boolean(selectedCompany?.id) && unitsQuery.isSuccess && Array.isArray(units),
    testIdPrefix,
  });

  const showGroupUnitCount = rentalModule === "FACTORY" && unitType === "SHOP";
  const isPhoneLayout = useErpPhoneLayout();
  // Phones in every mode: cards instead of the twelve-column table, and one primary action plus
  // a menu.
  const phoneCards = isPhoneLayout;
  const phoneHeaderActions = (
    <PropertyRentalPhoneHeaderActions
      selectedContractIds={selectedContractIds}
      setBulkPayOpen={setBulkPayOpen}
      testIdPrefix={testIdPrefix}
      setCreateUnitOpen={setCreateUnitOpen}
      unitType={unitType}
      showPaymentsLog={showPaymentsLog}
      navigate={navigate}
      paymentsLogUrl={paymentsLogUrl}
      runMonthly={runMonthly}
      canPostDue={canPostDue}
      postDue={postDue}
      contractedUnits={contractedUnits}
      toggleSelectAll={toggleSelectAll}
    />
  );
  const headerActions = (
    <PropertyRentalHeaderActions
      selectedContractIds={selectedContractIds}
      setBulkPayOpen={setBulkPayOpen}
      testIdPrefix={testIdPrefix}
      showPaymentsLog={showPaymentsLog}
      navigate={navigate}
      paymentsLogUrl={paymentsLogUrl}
      runMonthly={runMonthly}
      canPostDue={canPostDue}
      postDue={postDue}
      setCreateUnitOpen={setCreateUnitOpen}
      unitType={unitType}
    />
  );

  const headerSubtitle = "Click any unit to manage payments, modify rent, post guarantee, or end the contract.";
  const headerActionsForWidth = phoneCards ? phoneHeaderActions : headerActions;
  return {
    apiBase,
    bulkPayOpen,
    cashAccounts,
    confirmDeleteUnit,
    contractTotalsAreUsd,
    contractTotalsAvailable,
    localCurrencyView,
    contractedUnits,
    createUnitOpen,
    currentRole,
    deleteUnit,
    editableUnitInGroup,
    grouped,
    unitHeaderFilters,
    guaranteeLedgerMismatch,
    guaranteeValue,
    headerActionsForWidth,
    headerSubtitle,
    historicalAccountMismatch,
    historicalError,
    historicalLoading,
    historicalPayments,
    historyReconciliation,
    showGroupUnitCount,
    isLoading,
    isPropertiesRental,
    ledgerUsdMoney,
    newGroupName,
    openRenameGroup,
    openUnit,
    paidLabel,
    paidValue,
    phoneCards,
    reconciledAccountTotalsReady,
    renameGroup,
    renameLocationGroup,
    selectedCompany,
    selectedContractIds,
    selectedUnits,
    setBulkPayOpen,
    setConfirmDeleteUnitId,
    setCreateUnitOpen,
    setHistoryReconciliation,
    setNewGroupName,
    setOpenUnitId,
    setRenameGroup,
    setSelectedContractIds,
    showHistoricalPaid,
    summaryMoney,
    summaryPaid,
    testIdPrefix,
    toggleSelect,
    toggleSelectAll,
    totals,
    unitType,
    units,
    unitsQuery,
    usesRentExpensePaidBasis,
  };
}
export type PropertyRentalPageState = ReturnType<typeof usePropertyRentalPageState>;
