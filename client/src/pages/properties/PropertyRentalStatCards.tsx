// Extracted from ./PropertyRentalPage.tsx
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Boxes, Coins, ShieldCheck, Layers, Wallet, UsersRound } from "lucide-react";
import type { Unit } from "@/pages/properties/property-rental/types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertyRentalCatalog, PropertyRentalMessage } from "@/i18n/catalog/property-rental";

/** Title of the unit count. */
function TotalUnitsHeader({ isPropertiesRental }: { isPropertiesRental: boolean }) {
  const { t } = useModuleTranslation(propertyRentalCatalog);
  return (
    <CardHeader className="px-3 pt-3 pb-1">
      {isPropertiesRental && (
        <span className="properties-rentals-stat-icon" aria-hidden="true">
          <Boxes className="h-[19px] w-[19px]" />
        </span>
      )}
      <CardTitle className="text-[11px] text-muted-foreground font-normal tracking-wide">
        {t("property-rental.totalUnits")}
      </CardTitle>
    </CardHeader>
  );
}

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
  const { t } = useModuleTranslation(propertyRentalCatalog);
  return (
    <div
      className={
        isPropertiesRental
          ? "properties-rentals-kpis grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6"
          : "grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2"
      }
    >
      <Card className={isPropertiesRental ? "properties-rentals-stat properties-rentals-stat--units" : undefined}>
        <TotalUnitsHeader isPropertiesRental={isPropertiesRental} />
        <CardContent className="px-3 pb-3">
          <div className="text-lg font-bold" data-testid={`stat-${testIdPrefix}-total-units`}>
            {units.length}
          </div>
        </CardContent>
      </Card>
      <Card className={isPropertiesRental ? "properties-rentals-stat properties-rentals-stat--rent" : undefined}>
        <CardHeader className="px-3 pt-3 pb-1">
          {isPropertiesRental && (
            <span className="properties-rentals-stat-icon" aria-hidden="true">
              <Coins className="h-[19px] w-[19px]" />
            </span>
          )}
          <CardTitle className="text-[11px] text-muted-foreground font-normal tracking-wide">
            {t("property-rental.rentMonth")}
          </CardTitle>
        </CardHeader>
        <CardContent className="px-3 pb-3">
          <div
            className="text-lg font-bold text-blue-600 dark:text-blue-400"
            data-testid={`stat-${testIdPrefix}-monthly-rent`}
          >
            {summaryMoney(totals.totalMonthlyRent)}
          </div>
          <p className="text-[11px] text-muted-foreground mt-0.5">{t("property-rental.expectedFromActiveLeases")}</p>
        </CardContent>
      </Card>
      <Card className={isPropertiesRental ? "properties-rentals-stat properties-rentals-stat--guarantee" : undefined}>
        <CardHeader className="px-3 pt-3 pb-1">
          {isPropertiesRental && (
            <span className="properties-rentals-stat-icon" aria-hidden="true">
              <ShieldCheck className="h-[19px] w-[19px]" />
            </span>
          )}
          <CardTitle className="text-[11px] text-muted-foreground font-normal tracking-wide">
            {isPropertiesRental ? t("property-rental.guaranteeHeld") : t("property-rental.totalGuarantee")}
          </CardTitle>
        </CardHeader>
        <CardContent className="px-3 pb-3">
          <div
            className={`text-lg font-bold ${isPropertiesRental ? "text-destructive-soft-foreground" : ""}`}
            data-testid={`stat-${testIdPrefix}-total-guarantee`}
          >
            {guaranteeValue}
          </div>
        </CardContent>
      </Card>
      <RentPaidStat
        isPropertiesRental={isPropertiesRental}
        testIdPrefix={testIdPrefix}
        paidLabel={paidLabel}
        summaryPaid={summaryPaid}
        paidValue={paidValue}
        usesRentExpensePaidBasis={usesRentExpensePaidBasis}
      />
      {renderOutstandingRent({ isPropertiesRental, testIdPrefix, summaryMoney, totals })}
      <Card className={isPropertiesRental ? "properties-rentals-stat properties-rentals-stat--owed" : undefined}>
        <CardHeader className="px-3 pt-3 pb-1">
          {isPropertiesRental && (
            <span className="properties-rentals-stat-icon" aria-hidden="true">
              <UsersRound className="h-[19px] w-[19px]" />
            </span>
          )}
          <CardTitle className="text-[11px] text-muted-foreground font-normal tracking-wide">
            {isPropertiesRental ? t("property-rental.owedToTenants") : "CREDIT"}
          </CardTitle>
        </CardHeader>
        <CardContent className="px-3 pb-3">
          <div
            className={`text-lg font-bold ${isPropertiesRental ? "text-destructive-soft-foreground" : "text-success-soft-foreground"}`}
            data-testid={`stat-${testIdPrefix}-total-credit`}
          >
            {summaryMoney(totals.totalCredit)}
          </div>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            {isPropertiesRental
              ? t("property-rental.tenantPrepaymentsOverpayments")
              : t("property-rental.advanceOverpaid")}
          </p>
        </CardContent>
      </Card>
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
