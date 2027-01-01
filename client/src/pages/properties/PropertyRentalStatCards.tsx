import { Boxes, Coins, Layers, ShieldCheck, UsersRound, Wallet } from "lucide-react";
import { StatCard } from "@/components/StatCard";
import type { Unit } from "@/pages/properties/property-rental/types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertyRentalCatalog, type PropertyRentalMessageKey } from "@/i18n/catalog/property-rental";

type Translate = (key: PropertyRentalMessageKey) => string;

/** Properties: tenants owe the company. */
function landlordText(t: Translate) {
  return {
    guarantee: t("property-rental.guaranteeHeld"),
    owed: t("property-rental.toCollect"),
    owedHint: t("property-rental.tenantsOweYou"),
    owedTone: "info",
    credit: t("property-rental.owedToTenants"),
    creditHint: t("property-rental.tenantPrepaymentsOverpayments"),
    creditTone: "destructive",
  } as const;
}

/** ERP and Factory shops: rent still open, and rent paid ahead. */
function shopText(t: Translate, testIdPrefix: string) {
  const rentPayable = testIdPrefix === "erp-rental-shops";
  return {
    guarantee: t("property-rental.totalGuarantee"),
    owed: t("property-rental.outstanding"),
    owedHint: rentPayable ? t("property-rental.rentPayable") : t("property-rental.owedByTenants"),
    owedTone: "destructive",
    credit: t("property-rental.credit"),
    creditHint: t("property-rental.advanceOverpaid"),
    creditTone: "success",
  } as const;
}

interface PropertyRentalStatCardsProps {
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

/** The six summary figures of a rentals page (Properties warehouses and shops, ERP rental shops). */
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
}: PropertyRentalStatCardsProps) {
  const { t } = useModuleTranslation(propertyRentalCatalog);
  const text = isPropertiesRental ? landlordText(t) : shopText(t, testIdPrefix);
  const figure = (id: string, value: React.ReactNode) => (
    <span data-testid={`stat-${testIdPrefix}-${id}`}>{value}</span>
  );
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 2xl:grid-cols-6">
      <StatCard
        filled
        compact
        title={t("property-rental.totalUnits")}
        value={figure("total-units", units.length)}
        icon={Boxes}
        tone="default"
      />
      <StatCard
        filled
        compact
        title={t("property-rental.rentMonth")}
        value={figure("monthly-rent", summaryMoney(totals.totalMonthlyRent))}
        hint={t("property-rental.expectedFromActiveLeases")}
        icon={Coins}
      />
      <StatCard
        filled
        compact
        title={text.guarantee}
        value={figure("total-guarantee", guaranteeValue)}
        icon={ShieldCheck}
        tone="warning"
      />
      <StatCard
        filled
        compact
        title={paidLabel}
        value={figure("total-paid", paidValue)}
        hint={usesRentExpensePaidBasis && t("property-rental.recognizedRentLedgerBasis")}
        icon={Layers}
        tone={summaryPaid > 0 ? "success" : "default"}
      />
      <StatCard
        filled
        compact
        title={text.owed}
        value={figure("total-outstanding", summaryMoney(totals.totalOwed))}
        hint={text.owedHint}
        icon={Wallet}
        tone={text.owedTone}
      />
      <StatCard
        filled
        compact
        title={text.credit}
        value={figure("total-credit", summaryMoney(totals.totalCredit))}
        hint={text.creditHint}
        icon={UsersRound}
        tone={text.creditTone}
      />
    </div>
  );
}
