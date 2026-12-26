// Extracted from ./PropertyRentalPage.tsx
import { ErpMobileSummaryGrid } from "@/components/ui/erp-mobile-records";
import type { Unit } from "@/pages/properties/property-rental/types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertyRentalCatalog } from "@/i18n/catalog/property-rental";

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
  const { t } = useModuleTranslation(propertyRentalCatalog);
  return (
    <ErpMobileSummaryGrid
      className={isPropertiesRental ? "properties-rentals-mobile-stats" : undefined}
      data-testid={`summary-${testIdPrefix}`}
      items={[
        { label: t("property-rental.totalUnits"), value: units.length },
        {
          label: t("property-rental.rentMonth"),
          value: `${summaryMoney(totals.totalMonthlyRent)}`,
          valueClassName: "text-blue-600 dark:text-blue-400",
        },
        {
          label: isPropertiesRental ? t("property-rental.toCollect") : t("property-rental.outstanding"),
          value: `${summaryMoney(totals.totalOwed)}`,
          valueClassName: isPropertiesRental ? "text-success-soft-foreground" : "text-destructive-soft-foreground",
        },
        {
          label: isPropertiesRental ? t("property-rental.owedToTenants") : "CREDIT",
          value: `${summaryMoney(totals.totalCredit)}`,
          valueClassName: isPropertiesRental ? "text-destructive-soft-foreground" : "text-success-soft-foreground",
        },
        {
          label: isPropertiesRental ? t("property-rental.guaranteeHeld") : t("property-rental.totalGuarantee"),
          value: guaranteeValue,
          valueClassName: isPropertiesRental ? "text-destructive-soft-foreground" : undefined,
        },
        { label: usesRentExpensePaidBasis ? t("property-rental.totalPaidLedgerBasis") : paidLabel, value: paidValue },
      ]}
    />
  );
}
