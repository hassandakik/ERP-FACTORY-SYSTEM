// Extracted from ./PropertyRentalPage.tsx to keep that module under the source-size cap.
import type { ClientErrorLike } from "@/lib/clientError";
import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { rentalSectionHref } from "@/properties/config/rentalSections";
import { useErpPhoneLayout } from "@/hooks/use-erp-phone-layout";
import { authenticatedUserQueryOptions } from "@/contracts/sessionQueryContracts";
import type { Props, Unit } from "./property-rental/types";
import { formatMoneyDisplay } from "@/lib/moneyDisplay";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { isKwachaRentalDisplay, rentalDisplayTotals } from "./property-rental/rentalDisplayCurrency";
import { PropertyRentalPhoneHeaderActions } from "./PropertyRentalPhoneHeaderActions";
import { PropertyRentalHeaderActions } from "./PropertyRentalHeaderActions";
import { usePropertyRentalPageUiState } from "./usePropertyRentalPageUiState";
import { usePropertyRentalOverview } from "./usePropertyRentalOverview";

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
    grouped,
    totals: nativeTotals,
    usesRentExpensePaidBasis,
    contractTotalsAreUsd,
    reconciledAccountTotalsReady,
    summaryPaid,
    summaryGuarantee,
    paidLabel,
    paidFigure,
  } = overview;
  const currencyState = useCurrencyContext();
  const kwachaView = isKwachaRentalDisplay(currencyState);
  const convertedTotals = kwachaView ? rentalDisplayTotals(units, currencyState) : null;
  const totals = convertedTotals ?? nativeTotals;
  const contractTotalsAvailable = kwachaView ? convertedTotals !== null : contractTotalsAreUsd;
  const ledgerUsdMoney = (amount: number) => formatMoneyDisplay(amount, { currency: "USD" });
  const summaryMoney = (amount: number) =>
    contractTotalsAvailable ? formatMoneyDisplay(amount, { currency: kwachaView ? currencyState.selectedCurrency : "USD" }) : "Currency conversion unavailable — see contracts";
  const paidValue =
    kwachaView && !showHistoricalPaid && !usesRentExpensePaidBasis ? summaryMoney(totals.totalPaid) :
    paidFigure.amount === null
      ? showHistoricalPaid || usesRentExpensePaidBasis
        ? "Unavailable"
        : "Non-USD or unverified currencies — see contracts"
      : formatMoneyDisplay(paidFigure.amount, { currency: paidFigure.currency });
  const guaranteeValue = showHistoricalPaid
    ? reconciledAccountTotalsReady
      ? formatMoneyDisplay(summaryGuarantee, { currency: "USD" })
      : "Unavailable"
    : summaryMoney(totals.totalGuarantee);
  const historicalAccountMismatch =
    reconciledAccountTotalsReady &&
    historyReconciliation!.reconciled !== null &&
    historyReconciliation!.difference !== null &&
    Math.abs(historyReconciliation!.difference) > 1;
  const guaranteeLedgerMismatch =
    contractTotalsAreUsd &&
    reconciledAccountTotalsReady &&
    Math.abs(historyReconciliation!.depositBalance! - Math.round(nativeTotals.totalGuarantee * 100)) > 1;

  const runMonthly = useMutation({
    mutationFn: () => apiRequest("POST", apiBase + "/run-monthly"),
    onSuccess: () => {
      toast({ title: "Monthly ledger updated" });
      queryClient.invalidateQueries({ queryKey: [apiBase + "/units"] });
    },
  });

  // Wave 18 A: the units page no longer posts on load. Due scheduled payments and
  // accruals post from the daily job; Admin/Owner can post them now (same code
  // path, dated by the company's business date, audited).
  const { data: currentUser } = useQuery(authenticatedUserQueryOptions());
  const currentRole = currentUser?.currentRole ?? currentUser?.role ?? "";
  const canPostDue = currentRole === "Admin" || currentRole === "Owner" || currentRole === "Developer";
  const paymentsLogUrl = rentalSectionHref(rentalModule, "payments");
  // Factory Payments Log is an admin page. Do not show a link that the
  // central Factory route guard will immediately reject for other roles.
  const showPaymentsLog = Boolean(
    !isPropertiesRental && (rentalModule !== "FACTORY" || currentRole === "Admin" || currentRole === "Developer")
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
      queryClient.invalidateQueries({ queryKey: [apiBase + "/units"] });
      queryClient.invalidateQueries({ queryKey: [apiBase + "/payments/scheduled"] });
    },
    onError: (e: ClientErrorLike) => {
      toast({ title: "Could not post due accruals", description: e.message, variant: "destructive" });
    },
  });

  const deleteUnit = useMutation({
    mutationFn: (id: number) => apiRequest("DELETE", `${apiBase}/units/${id}`),
    onSuccess: () => {
      toast({ title: "Unit deleted" });
      queryClient.invalidateQueries({ queryKey: [apiBase + "/units"] });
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
      queryClient.invalidateQueries({ queryKey: [apiBase + "/units"] });
      setRenameGroup(null);
    },
    onError: (e: ClientErrorLike) =>
      toast({ title: "Could not rename location group", description: e.message, variant: "destructive" }),
  });

  const editableUnitInGroup = (groupUnits: Unit[]) =>
    groupUnits.find((u) => u.unitType === unitType && !u.isShared && !u.isInternalLeaseProjection);
  const openRenameGroup = (name: string, groupUnits: Unit[]) => {
    const unit = editableUnitInGroup(groupUnits);
    if (!isPropertiesRental || !unit) return;
    setRenameGroup({
      name,
      unitId: unit.id,
      count: groupUnits.filter((u) => u.unitType === unitType && !u.isShared && !u.isInternalLeaseProjection).length,
    });
    setNewGroupName(name);
  };

  const openUnit = units.find((u) => u.id === openUnitId) ?? null;
  const confirmDeleteUnit = confirmDeleteUnitId ? (units.find((u) => u.id === confirmDeleteUnitId) ?? null) : null;

  // ── Bulk payment selection state ──────────────────────────
  const [selectedContractIds, setSelectedContractIds] = useState<Set<number>>(new Set());
  const [bulkPayOpen, setBulkPayOpen] = useState(false);

  const contractedUnits = useMemo(
    () => units.filter((u) => u.contract && !u.isShared && !u.isInternalLeaseProjection),
    [units]
  );

  const toggleSelect = (contractId: number, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedContractIds((prev) => {
      const next = new Set(prev);
      if (next.has(contractId)) next.delete(contractId);
      else next.add(contractId);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedContractIds.size === contractedUnits.length) {
      setSelectedContractIds(new Set());
    } else {
      setSelectedContractIds(new Set(contractedUnits.map((u) => u.contract!.id)));
    }
  };

  const selectedUnits = useMemo(
    () => units.filter((u) => u.contract && selectedContractIds.has(u.contract.id)),
    [units, selectedContractIds]
  );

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
    kwachaView,
    contractedUnits,
    createUnitOpen,
    currentRole,
    deleteUnit,
    editableUnitInGroup,
    grouped,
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
