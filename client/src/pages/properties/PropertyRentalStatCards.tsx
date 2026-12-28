import type { ReactNode } from "react";
import { Boxes, Coins, Layers, ShieldCheck, UsersRound, Wallet } from "lucide-react";
import { StatCard, type StatCardProps } from "@/components/StatCard";
import type { Unit } from "@/pages/properties/property-rental/types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertyRentalCatalog } from "@/i18n/catalog/property-rental";

export interface PropertyRentalStatCardsProps {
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
}

type RentalStat = Pick<StatCardProps, "title" | "icon" | "tone" | "valueTone" | "hint"> & {
  id: string;
  value: ReactNode;
};

/**
 * The money owed either way. Properties is the landlord, so unpaid rent is money to collect;
 * ERP and Factory read the same totals as rent still outstanding.
 */
function useBalanceStats({
  isPropertiesRental,
  testIdPrefix,
  summaryMoney,
  totals,
}: PropertyRentalStatCardsProps): RentalStat[] {
  const { t } = useModuleTranslation(propertyRentalCatalog);
  const owed = summaryMoney(totals.totalOwed);
  const credit = summaryMoney(totals.totalCredit);
  if (isPropertiesRental) {
    return [
      {
        id: "total-outstanding",
        title: t("property-rental.toCollect"),
        value: owed,
        icon: Wallet,
        tone: "success",
        valueTone: "success",
        hint: t("property-rental.tenantsOweYou"),
      },
      {
        id: "total-credit",
        title: t("property-rental.owedToTenants"),
        value: credit,
        icon: UsersRound,
        tone: "destructive",
        valueTone: "destructive",
        hint: t("property-rental.tenantPrepaymentsOverpayments"),
      },
    ];
  }
  return [
    {
      id: "total-outstanding",
      title: t("property-rental.outstanding"),
      value: owed,
      icon: Wallet,
      tone: "destructive",
      valueTone: "destructive",
      hint: testIdPrefix === "erp-rental-shops" ? t("property-rental.rentPayable") : t("property-rental.owedByTenants"),
    },
    {
      id: "total-credit",
      title: t("property-rental.credit"),
      value: credit,
      icon: UsersRound,
      tone: "success",
      valueTone: "success",
      hint: t("property-rental.advanceOverpaid"),
    },
  ];
}

/** Summary of the rental units; the same tiles in Properties, ERP and Factory. */
export function PropertyRentalStatCards(props: PropertyRentalStatCardsProps) {
  const { t } = useModuleTranslation(propertyRentalCatalog);
  const { isPropertiesRental, testIdPrefix, units, summaryMoney, totals } = props;
  const balances = useBalanceStats(props);
  const stats: RentalStat[] = [
    { id: "total-units", title: t("property-rental.totalUnits"), value: units.length, icon: Boxes, tone: "default" },
    {
      id: "monthly-rent",
      title: t("property-rental.rentMonth"),
      value: summaryMoney(totals.totalMonthlyRent),
      icon: Coins,
      tone: "primary",
      hint: t("property-rental.expectedFromActiveLeases"),
    },
    {
      id: "total-guarantee",
      title: isPropertiesRental ? t("property-rental.guaranteeHeld") : t("property-rental.totalGuarantee"),
      value: props.guaranteeValue,
      icon: ShieldCheck,
      tone: "warning",
    },
    {
      id: "total-paid",
      title: props.paidLabel,
      value: props.paidValue,
      icon: Layers,
      tone: "success",
      valueTone: props.summaryPaid > 0 ? "success" : "default",
      hint: props.usesRentExpensePaidBasis ? t("property-rental.recognizedRentLedgerBasis") : undefined,
    },
    ...balances,
  ];
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 2xl:grid-cols-6">
      {stats.map(({ id, value, ...stat }) => (
        <StatCard
          key={id}
          compact
          {...stat}
          value={<span data-testid={`stat-${testIdPrefix}-${id}`}>{value}</span>}
          data-testid={`card-${testIdPrefix}-${id}`}
        />
      ))}
    </div>
  );
}
