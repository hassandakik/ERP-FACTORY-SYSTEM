// Extracted from ./usePropertyRentalPageState.tsx
import { useQuery } from "@tanstack/react-query";
import { getAppDate } from "@/lib/queryClient";
import { visibleTabInterval } from "@/lib/queryPolicies";
import type { Props } from "./property-rental/types";
import { useGroupedRentalUnits, useRentalOverview } from "@/hooks/rental/useRentalOverview";
import { hasSingleUsdBasis, rentalReportingFigure } from "@/pages/properties/config/rentalReportingPresentation";
import type { usePropertyRentalPageUiState } from "./usePropertyRentalPageUiState";

export function usePropertyRentalOverview(
  {
    units,
    selectedCompany,
    showHistoricalPaid,
    historicalLoading,
    historicalError,
    historyReconciliation,
  }: Pick<
    ReturnType<typeof usePropertyRentalPageUiState>,
    | "units"
    | "selectedCompany"
    | "showHistoricalPaid"
    | "historicalLoading"
    | "historicalError"
    | "historyReconciliation"
  >,
  rentalModule: Props["rentalModule"],
  unitType: Props["unitType"]
) {
  const grouped = useGroupedRentalUnits(units);
  const totals = useRentalOverview(units);

  // HADI L'SHI ERP Shop Rentals: the owner wants the Total Paid tile to equal
  // the recognized Rent Expense ledger, not the active-contract receipts subtotal.
  // This is presentation ONLY: no rent payments, vouchers or cash balances change.
  // Read the same account/date basis as the existing monthly ledger report.
  const usesRentExpensePaidBasis = rentalModule === "ERP" && unitType === "SHOP" && selectedCompany?.id === 1;
  const rentalBusinessDay = getAppDate();
  const { data: rentExpenseSummary } = useQuery<{ grandTotal: { closingBalance: number } }>({
    queryKey: [
      "/api/reports/ledger-monthly-summary",
      1007,
      selectedCompany?.id,
      rentalBusinessDay,
      "shop-rental-paid-kpi",
    ],
    queryFn: async () => {
      const response = await fetch(
        `/api/reports/ledger-monthly-summary/1007?startDate=${rentalBusinessDay.slice(0, 4)}-01-01&endDate=${rentalBusinessDay}`,
        { credentials: "include" }
      );
      if (!response.ok) throw new Error("Failed to load posted rent expense");
      return response.json();
    },
    enabled: usesRentExpensePaidBasis,
  });
  // Monthly ledger closingBalance is CREDIT-positive; expense debit is negative.
  // Never fall back to contract receipts on query failure: that would show a
  // misleading mismatched Total Paid value on this specific page.
  const postedRentExpensePaid =
    usesRentExpensePaidBasis &&
    typeof rentExpenseSummary?.grandTotal?.closingBalance === "number" &&
    Number.isFinite(rentExpenseSummary.grandTotal.closingBalance)
      ? -rentExpenseSummary.grandTotal.closingBalance
      : null;

  // Contracts carry their own recorded currency. Never label an unconverted
  // mixture as USD merely because the historical summary defaulted to dollars.
  const contractTotalsAreUsd = hasSingleUsdBasis(
    units
      .filter((unit) => unit.contract && !unit.isInternalLeaseProjection)
      .map((unit) => ({ currency: unit.contract?.currency }))
  );

  // The two ledger-backed cards are independently usable even if payment-history
  // reconciliation fails. The full reconciliation remains gated below.
  const scopedSnapshot = showHistoricalPaid && historyReconciliation?.companyId === selectedCompany?.id
    ? historyReconciliation
    : null;
  const currentBalance = useQuery<{ rentAndCashBalance: number | null }>({
    queryKey: ["/api/properties/rental/payments", { companyId: selectedCompany?.id, view: "warehouse-balance-summary" }],
    enabled: showHistoricalPaid && !!selectedCompany?.id,
    queryFn: async ({ signal }) => {
      const response = await fetch("/api/properties/rental/payments?view=warehouse-balance-summary", {
        credentials: "include",
        cache: "no-store",
        signal,
      });
      if (!response.ok) throw new Error("Failed to load current rent and cash balances");
      return response.json();
    },
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    refetchInterval: visibleTabInterval(30_000),
    refetchIntervalInBackground: false,
  });
  const currentRentAndCashBalance = currentBalance.isError ? null : currentBalance.data?.rentAndCashBalance ?? null;
  const rentAndCashReady = currentRentAndCashBalance !== null;
  const guaranteeReady = scopedSnapshot?.depositBalance != null;
  const reconciledAccountTotalsReady =
    showHistoricalPaid &&
    !historicalLoading &&
    !historicalError &&
    historyReconciliation !== null &&
    historyReconciliation.companyId === selectedCompany?.id &&
    !historyReconciliation.loading &&
    historyReconciliation.rentAndCashBalance !== null &&
    historyReconciliation.depositBalance !== null &&
    historyReconciliation.accountSum !== null;
  // The live warehouse KPI is separate from the fixed historical reconciliation.
  // Dedicated ledger movements plus other posted rental receipts, net of transfers.
  const summaryPaid = showHistoricalPaid
    ? rentAndCashReady
      ? currentRentAndCashBalance! / 100
      : 0
    : usesRentExpensePaidBasis
      ? (postedRentExpensePaid ?? 0)
      : totals.totalPaid;
  const summaryGuarantee = showHistoricalPaid
    ? guaranteeReady
      ? historyReconciliation!.depositBalance! / 100
      : 0
    : totals.totalGuarantee;
  const paidLabel = showHistoricalPaid ? "RENT + CASH BALANCES" : "TOTAL PAID";
  const paidFigure = rentalReportingFigure(
    showHistoricalPaid
      ? rentAndCashReady
        ? summaryPaid
        : null
      : usesRentExpensePaidBasis
        ? postedRentExpensePaid
        : contractTotalsAreUsd
          ? summaryPaid
          : null,
    showHistoricalPaid
      ? "reconciled-account-balances"
      : usesRentExpensePaidBasis
        ? "posted-ledger-expense"
        : "contract-paid",
    usesRentExpensePaidBasis ? rentalBusinessDay : null
  );
  return {
    grouped,
    totals,
    usesRentExpensePaidBasis,
    contractTotalsAreUsd,
    reconciledAccountTotalsReady,
    guaranteeReady,
    summaryPaid,
    summaryGuarantee,
    paidLabel,
    paidFigure,
  };
}
