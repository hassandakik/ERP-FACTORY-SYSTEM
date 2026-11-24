// Extracted from ./PropertyRentalPage.tsx
import { ErpMobileSummaryGrid } from "@/components/ui/erp-mobile-records";
import type { Unit } from "@/pages/properties/property-rental/types";

export function PropertyRentalMobileSummary({
  isPropertiesRental,
  testIdPrefix,
  units,
  summaryMoney,
  totals,
  guaranteeValue,
  usesRentExpensePaidBasis,
  paidLabel,
  paidValue,
}: {
  isPropertiesRental: boolean;
  testIdPrefix: string;
  units: Unit[];
  summaryMoney: (amount: number) => string;
  totals: {
    totalGuarantee: number;
    totalOwed: number;
    totalCredit: number;
    totalPaid: number;
    totalMonthlyRent: number;
  };
  guaranteeValue: string;
  usesRentExpensePaidBasis: boolean;
  paidLabel: string;
  paidValue: string;
}) {
  return (
    <ErpMobileSummaryGrid
      className={isPropertiesRental ? "properties-rentals-mobile-stats" : undefined}
      data-testid={`summary-${testIdPrefix}`}
      items={[
        { label: "TOTAL UNITS", value: units.length },
        {
          label: "RENT / MONTH",
          value: `${summaryMoney(totals.totalMonthlyRent)}`,
          valueClassName: "text-blue-600 dark:text-blue-400",
        },
        {
          label: isPropertiesRental ? "TO COLLECT" : "OUTSTANDING",
          value: `${summaryMoney(totals.totalOwed)}`,
          valueClassName: isPropertiesRental ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400",
        },
        {
          label: isPropertiesRental ? "OWED TO TENANTS" : "CREDIT",
          value: `${summaryMoney(totals.totalCredit)}`,
          valueClassName: isPropertiesRental ? "text-red-600 dark:text-red-400" : "text-green-600 dark:text-green-400",
        },
        {
          label: isPropertiesRental ? "GUARANTEE HELD" : "TOTAL GUARANTEE",
          value: guaranteeValue,
          valueClassName: isPropertiesRental ? "text-red-600 dark:text-red-400" : undefined,
        },
        { label: usesRentExpensePaidBasis ? "TOTAL PAID · LEDGER BASIS" : paidLabel, value: paidValue },
      ]}
    />
  );
}
