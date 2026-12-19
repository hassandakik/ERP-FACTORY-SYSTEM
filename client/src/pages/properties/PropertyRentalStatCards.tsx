// Extracted from ./PropertyRentalPage.tsx
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Boxes, Coins, ShieldCheck, Layers, Wallet, UsersRound } from "lucide-react";
import type { Unit } from "@/pages/properties/property-rental/types";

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
      <Card className={isPropertiesRental ? "properties-rentals-stat properties-rentals-stat--units" : undefined}>
        <CardHeader className="px-3 pt-3 pb-1">
          {isPropertiesRental && (
            <span className="properties-rentals-stat-icon" aria-hidden="true">
              <Boxes className="h-[19px] w-[19px]" />
            </span>
          )}
          <CardTitle className="text-[11px] text-muted-foreground font-normal tracking-wide">TOTAL UNITS</CardTitle>
        </CardHeader>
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
          <CardTitle className="text-[11px] text-muted-foreground font-normal tracking-wide">RENT / MONTH</CardTitle>
        </CardHeader>
        <CardContent className="px-3 pb-3">
          <div
            className="text-lg font-bold text-blue-600 dark:text-blue-400"
            data-testid={`stat-${testIdPrefix}-monthly-rent`}
          >
            {summaryMoney(totals.totalMonthlyRent)}
          </div>
          <p className="text-[11px] text-muted-foreground mt-0.5">expected from active leases</p>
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
            {isPropertiesRental ? "GUARANTEE HELD" : "TOTAL GUARANTEE"}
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
            {isPropertiesRental ? "OWED TO TENANTS" : "CREDIT"}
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
            {isPropertiesRental ? "tenant prepayments / overpayments" : "advance / overpaid"}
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
          <p className="text-[11px] text-muted-foreground mt-0.5">Recognized rent · ledger basis, including accruals</p>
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
          {isPropertiesRental ? "TO COLLECT" : "OUTSTANDING"}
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
          {isPropertiesRental
            ? "tenants owe you"
            : testIdPrefix === "erp-rental-shops"
              ? "rent payable"
              : "owed by tenants"}
        </p>
      </CardContent>
    </Card>
  );
}
