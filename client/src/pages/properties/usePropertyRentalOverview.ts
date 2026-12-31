// Extracted from ./usePropertyRentalPageState.tsx
import { hasCompanyRule } from "@shared/companyRules";
import { useQuery } from "@tanstack/react-query";
import { apiRequest, getAppDate } from "@/lib/queryClient";
import { usePropertiesRentalBalanceSummary } from "@/hooks/rental/usePropertiesRentalBalanceSummary";
import type { Props } from "./property-rental/types";
import { useGroupedRentalUnits, useRentalOverview } from "@/hooks/rental/useRentalOverview";
import { hasSingleUsdBasis, rentalReportingFigure } from "@/pages/properties/config/rentalReportingPresentation";
import type { usePropertyRentalPageUiState } from "./usePropertyRentalPageUiState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertyRentalCatalog } from "@/i18n/catalog/property-rental";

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

type RentExpenseSummary = { grandTotal: { closingBalance: number } };

async function fetchRentExpenseSummary(businessDay: string): Promise<RentExpenseSummary> {
  const response = await apiRequest(
    "GET",
    `/api/reports/ledger-monthly-summary/1007?startDate=${businessDay.slice(0, 4)}-01-01&endDate=${businessDay}`
  );
  return response.json();
}

function showsRentExpense(
  company: Parameters<typeof hasCompanyRule>[0],
  rentalModule: Props["rentalModule"],
  unitType: Props["unitType"]
) {
  return rentalModule === "ERP" && unitType === "SHOP" && hasCompanyRule(company, "linked_shop_rent");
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
  const { t } = useModuleTranslation(propertyRentalCatalog);
  const grouped = useGroupedRentalUnits(units);
  const totals = useRentalOverview(units);

  // HADI L'SHI ERP Shop Rentals: the owner wants the Total Paid tile to equal
  // the recognized Rent Expense ledger, not the active-contract receipts subtotal.
  // This is presentation ONLY: no rent payments, vouchers or cash balances change.
  // Read the same account/date basis as the existing monthly ledger report.
  const usesRentExpensePaidBasis = showsRentExpense(selectedCompany, rentalModule, unitType);
  const rentalBusinessDay = getAppDate();
  const { data: rentExpenseSummary } = useQuery<RentExpenseSummary>({
    queryKey: [
      "/api/reports/ledger-monthly-summary",
      1007,
      selectedCompany?.id,
      rentalBusinessDay,
      "shop-rental-paid-kpi",
    ],
    queryFn: () => fetchRentExpenseSummary(rentalBusinessDay),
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
  const { rentAndCashBalance: currentRentAndCashBalance, depositBalance: guaranteeBalance } =
    usePropertiesRentalBalanceSummary(selectedCompany?.id, showHistoricalPaid);
  const rentAndCashReady = currentRentAndCashBalance !== null;
  const guaranteeReady = guaranteeBalance !== null;
  const reconciledAccountTotalsReady = reconciliationTotalsReady({
    showHistoricalPaid,
    historicalLoading,
    historicalError,
    historyReconciliation,
    companyId: selectedCompany?.id,
  });
  // The live warehouse KPI is separate from the fixed historical reconciliation.
  // The live card uses the all-time Rental Income ledger balance.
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
  const paidLabel = showHistoricalPaid ? t("property-rental.rentCashBalances") : t("property-rental.totalPaid");
  const resolvePaidFigure = () =>
    rentalReportingFigure(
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
        ? "posted-ledger-income"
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
