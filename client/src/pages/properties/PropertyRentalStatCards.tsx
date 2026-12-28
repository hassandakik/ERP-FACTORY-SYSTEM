import { UnitsStat, RentStat, GuaranteeStat, CreditStat } from "./PropertyRentalStatParts";
// Extracted from ./PropertyRentalPage.tsx
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Layers, Wallet } from "lucide-react";
import type { Unit } from "@/pages/properties/property-rental/types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertyRentalCatalog, PropertyRentalMessage } from "@/i18n/catalog/property-rental";

export function PropertyRentalStatCards({
  isPropertiesRental,
  testIdPrefix,
  units,
  summaryMoney,
  totals,
  guaranteeValue,
  paidLabel,
  summaryPaid,
  paidValue,
  usesRentExpensePaidBasis,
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
  paidLabel: string;
  summaryPaid: number;
  paidValue: string;
  usesRentExpensePaidBasis: boolean;
}) {
  return (
    <div
      className={
        isPropertiesRental
          ? "properties-rentals-kpis grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6"
          : "grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2"
      }
    >
      <UnitsStat isPropertiesRental={isPropertiesRental} testIdPrefix={testIdPrefix} units={units} />
      <RentStat
        isPropertiesRental={isPropertiesRental}
        testIdPrefix={testIdPrefix}
        summaryMoney={summaryMoney}
        totals={totals}
      />
      <GuaranteeStat
        isPropertiesRental={isPropertiesRental}
        testIdPrefix={testIdPrefix}
        guaranteeValue={guaranteeValue}
      />
      <RentPaidStat
        isPropertiesRental={isPropertiesRental}
        testIdPrefix={testIdPrefix}
        paidLabel={paidLabel}
        summaryPaid={summaryPaid}
        paidValue={paidValue}
        usesRentExpensePaidBasis={usesRentExpensePaidBasis}
      />
      {renderOutstandingRent({ isPropertiesRental, testIdPrefix, summaryMoney, totals })}
      <CreditStat
        isPropertiesRental={isPropertiesRental}
        testIdPrefix={testIdPrefix}
        summaryMoney={summaryMoney}
        totals={totals}
      />
    </div>
  );
}

function RentPaidStat({
  isPropertiesRental,
  testIdPrefix,
  paidLabel,
  summaryPaid,
  paidValue,
  usesRentExpensePaidBasis,
}: Pick<
  Parameters<typeof PropertyRentalStatCards>[0],
  "isPropertiesRental" | "testIdPrefix" | "paidLabel" | "summaryPaid" | "paidValue" | "usesRentExpensePaidBasis"
>) {
  const { t } = useModuleTranslation(propertyRentalCatalog);
  return (
    <Card className={isPropertiesRental ? "properties-rentals-stat properties-rentals-stat--paid" : undefined}>
      <CardHeader className="px-3 pt-3 pb-1">
        {isPropertiesRental && (
          <span className="properties-rentals-stat-icon" aria-hidden="true">
            <Layers className="h-[19px] w-[19px]" />
          </span>
        )}
        <CardTitle className="text-[11px] text-muted-foreground font-normal tracking-wide">{paidLabel}</CardTitle>
      </CardHeader>
      <CardContent className="px-3 pb-3">
        <div
          className={`text-lg font-bold ${summaryPaid > 0 ? "text-success-soft-foreground" : ""}`}
          data-testid={`stat-${testIdPrefix}-total-paid`}
        >
          {paidValue}
        </div>
        {usesRentExpensePaidBasis && (
          <p className="text-[11px] text-muted-foreground mt-0.5">{t("property-rental.recognizedRentLedgerBasis")}</p>
        )}
      </CardContent>
    </Card>
  );
}

function renderOutstandingRent({
  isPropertiesRental,
  testIdPrefix,
  summaryMoney,
  totals,
}: Pick<
  Parameters<typeof PropertyRentalStatCards>[0],
  "isPropertiesRental" | "testIdPrefix" | "summaryMoney" | "totals"
>) {
  return (
    <Card className={isPropertiesRental ? "properties-rentals-stat properties-rentals-stat--collect" : undefined}>
      <CardHeader className="px-3 pt-3 pb-1">
        {isPropertiesRental && (
          <span className="properties-rentals-stat-icon" aria-hidden="true">
            <Wallet className="h-[19px] w-[19px]" />
          </span>
        )}
        <CardTitle className="text-[11px] text-muted-foreground font-normal tracking-wide">
          {isPropertiesRental ? (
            <PropertyRentalMessage k="property-rental.toCollect" />
          ) : (
            <PropertyRentalMessage k="property-rental.outstanding" />
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="px-3 pb-3">
        <div
          className={`text-lg font-bold ${isPropertiesRental ? "text-success-soft-foreground" : "text-destructive-soft-foreground"}`}
          data-testid={`stat-${testIdPrefix}-total-outstanding`}
        >
          {summaryMoney(totals.totalOwed)}
        </div>
        <p className="text-[11px] text-muted-foreground mt-0.5">
          {isPropertiesRental ? (
            <PropertyRentalMessage k="property-rental.tenantsOweYou" />
          ) : testIdPrefix === "erp-rental-shops" ? (
            <PropertyRentalMessage k="property-rental.rentPayable" />
          ) : (
            <PropertyRentalMessage k="property-rental.owedByTenants" />
          )}
        </p>
      </CardContent>
    </Card>
  );
}
