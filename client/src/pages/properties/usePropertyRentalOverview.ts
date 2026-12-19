// Extracted from ./usePropertyRentalPageState.tsx
import { useQuery } from "@tanstack/react-query";
import { apiRequest, getAppDate } from "@/lib/queryClient";
import { visibleTabInterval } from "@/lib/queryPolicies";
import { API } from "@/lib/api/endpoints";
import type { Props } from "./property-rental/types";
import { useGroupedRentalUnits, useRentalOverview } from "@/hooks/rental/useRentalOverview";
import { hasSingleUsdBasis, rentalReportingFigure } from "@/pages/properties/config/rentalReportingPresentation";
import type { usePropertyRentalPageUiState } from "./usePropertyRentalPageUiState";

/** One cache entry per company for the warehouse rent and cash balance card. */
const currentBalanceKey = (companyId?: number) => [
  API.properties.rentalPayments.path,
  { companyId, view: "warehouse-balance-summary" },
];

type UiState = ReturnType<typeof usePropertyRentalPageUiState>;

/** The full historical reconciliation is usable only once it has loaded completely for this company. */
function reconciliationTotalsReady(input: {
  showHistoricalPaid: UiState["showHistoricalPaid"];
  historicalLoading: UiState["historicalLoading"];
  historicalError: UiState["historicalError"];
  historyReconciliation: UiState["historyReconciliation"];
  companyId: number | undefined;
}): boolean {
  const { historyReconciliation } = input;
  return (
    input.showHistoricalPaid &&
    !input.historicalLoading &&
    !input.historicalError &&
    historyReconciliation !== null &&
    historyReconciliation.companyId === input.companyId &&
    !historyReconciliation.loading &&
    historyReconciliation.rentAndCashBalance !== null &&
    historyReconciliation.depositBalance !== null &&
    historyReconciliation.accountSum !== null
  );
}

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
      const response = await apiRequest(
        "GET",
        `/api/reports/ledger-monthly-summary/1007?startDate=${rentalBusinessDay.slice(0, 4)}-01-01&endDate=${rentalBusinessDay}`
      );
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
  const { currentBalance, scopedSnapshot, contractTotalsAreUsd } = useRentalBalance(
    units,
    showHistoricalPaid,
    historyReconciliation,
    selectedCompany
  );
  const currentRentAndCashBalance = currentBalance.isError ? null : (currentBalance.data?.rentAndCashBalance ?? null);
  const rentAndCashReady = currentRentAndCashBalance !== null;
  const guaranteeBalance = scopedSnapshot?.depositBalance ?? null;
  const guaranteeReady = guaranteeBalance !== null;
  const reconciledAccountTotalsReady = reconciliationTotalsReady({
    showHistoricalPaid,
    historicalLoading,
    historicalError,
    historyReconciliation,
    companyId: selectedCompany?.id,
  });
  // The live warehouse KPI is separate from the fixed historical reconciliation.
  // Dedicated ledger movements plus other posted rental receipts, net of transfers.
  const summaryPaid = getSummaryPaid(
    showHistoricalPaid,
    currentRentAndCashBalance,
    usesRentExpensePaidBasis,
    postedRentExpensePaid,
    totals
  );
  const summaryGuarantee = showHistoricalPaid
    ? guaranteeBalance !== null
      ? guaranteeBalance / 100
      : 0
    : totals.totalGuarantee;
  const paidLabel = showHistoricalPaid ? "RENT + CASH BALANCES" : "TOTAL PAID";
  const resolvePaidFigure = () => rentalReportingFigure(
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
  const paidFigure = resolvePaidFigure();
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

function useRentalBalance(
  units: import("./property-rental/types").Unit[],
  showHistoricalPaid: boolean,
  historyReconciliation: import("./property-rental/components/PaymentsReconciliation").ReconciliationSnapshot | null,
  selectedCompany: import("../../contexts/useCompanySelectionState").Company | null
) {
  const contractTotalsAreUsd = hasSingleUsdBasis(
    units
      .filter((unit) => unit.contract && !unit.isInternalLeaseProjection)
      .map((unit) => ({ currency: unit.contract?.currency }))
  );

  // The two ledger-backed cards are independently usable even if payment-history
  // reconciliation fails. The full reconciliation remains gated below.
  const scopedSnapshot =
    showHistoricalPaid && historyReconciliation?.companyId === selectedCompany?.id ? historyReconciliation : null;
  const currentBalance = useQuery<{ rentAndCashBalance: number | null }>({
    queryKey: currentBalanceKey(selectedCompany?.id),
    enabled: showHistoricalPaid && !!selectedCompany?.id,
    queryFn: async () => {
      const response = await apiRequest("GET", API.properties.rentalBalanceSummary.path);
      return response.json();
    },
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    refetchInterval: visibleTabInterval(30000),
    refetchIntervalInBackground: false,
  });
  return { currentBalance, scopedSnapshot, contractTotalsAreUsd };
}

function getSummaryPaid(
  showHistoricalPaid: boolean,
  currentRentAndCashBalance: number | null,
  usesRentExpensePaidBasis: boolean,
  postedRentExpensePaid: number | null,
  totals: {
    totalGuarantee: number;
    totalOwed: number;
    totalCredit: number;
    totalPaid: number;
    totalMonthlyRent: number;
  }
) {
  return showHistoricalPaid
    ? currentRentAndCashBalance !== null
      ? currentRentAndCashBalance / 100
      : 0
    : usesRentExpensePaidBasis
      ? (postedRentExpensePaid ?? 0)
      : totals.totalPaid;
}
