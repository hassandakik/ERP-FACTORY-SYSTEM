import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Boxes, Coins, ShieldCheck, UsersRound } from "lucide-react";
import type { Unit } from "@/pages/properties/property-rental/types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertyRentalCatalog } from "@/i18n/catalog/property-rental";

export function UnitsStat({
  isPropertiesRental,
  testIdPrefix,
  units,
}: {
  isPropertiesRental: boolean;
  testIdPrefix: string;
  units: Unit[];
}) {
  return (
    <Card className={isPropertiesRental ? "properties-rentals-stat properties-rentals-stat--units" : undefined}>
      <TotalUnitsHeader isPropertiesRental={isPropertiesRental} />
      <CardContent className="px-3 pb-3">
        <div className="text-lg font-bold" data-testid={`stat-${testIdPrefix}-total-units`}>
          {units.length}
        </div>
      </CardContent>
    </Card>
  );
}

export function RentStat({
  isPropertiesRental,
  testIdPrefix,
  summaryMoney,
  totals,
}: {
  isPropertiesRental: boolean;
  testIdPrefix: string;
  summaryMoney: (amount: number) => string;
  totals: { totalMonthlyRent: number };
}) {
  const { t } = useModuleTranslation(propertyRentalCatalog);
  return (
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
  );
}

export function GuaranteeStat({
  isPropertiesRental,
  testIdPrefix,
  guaranteeValue,
}: {
  isPropertiesRental: boolean;
  testIdPrefix: string;
  guaranteeValue: string;
}) {
  const { t } = useModuleTranslation(propertyRentalCatalog);
  return (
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
  );
}

export function CreditStat({
  isPropertiesRental,
  testIdPrefix,
  summaryMoney,
  totals,
}: {
  isPropertiesRental: boolean;
  testIdPrefix: string;
  summaryMoney: (amount: number) => string;
  totals: { totalCredit: number };
}) {
  const { t } = useModuleTranslation(propertyRentalCatalog);
  return (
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
  );
}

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
