import { labelSet } from "@/i18n/labelSet";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { type Overview } from "./FactoryDispatchOrderDashboardTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, factoryLoadingText } from "@/i18n/catalog/factory-loading";
import { formatUsd } from "@/lib/moneyDisplay";

type Charge = Overview["charges"][number];

/**
 * Overview Charges tab: the complete order-overview charge list (uncapped).
 * Amount is money and is never offered; the summary cards keep every charge.
 */
export const overviewChargeColumns = defineLoadedTableColumns(
  ["name", "account", "appliesTo", "status"] as const,
  labelSet(
    {
      name: "factory-loading.charge",
      account: "factory-loading.ledgerAccount",
      appliesTo: "factory-loading.appliesTo",
      status: "factory-loading.status",
    },
    factoryLoadingText
  ),
  { name: "text", account: "text", appliesTo: "text", status: "text" },
  {
    name: (charge: Charge) => charge.name || null,
    account: (charge: Charge) => charge.accountName || charge.accountCode || null,
    appliesTo: (charge: Charge) =>
      charge.dispatchNumber === null
        ? factoryLoadingText("factory-loading.originalLoading")
        : factoryLoadingText("factory-loading.trip2", { dispatchNumber: String(charge.dispatchNumber) }),
    status: (charge: Charge) => charge.status.toLowerCase(),
  }
);

export function ChargeSummaryCards({ summary }: { summary: Overview["summary"] }) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
      {(
        [
          [t("factory-loading.tripBillable"), summary.billableCharges],
          [t("factory-loading.tripDiscounts"), summary.discounts],
          [t("factory-loading.originalLoadingCharges"), summary.originalOrderCharges],
          [t("factory-loading.internalCosts"), summary.internalExpenses],
        ] as const
      ).map(([label, amount]) => (
        <div key={label} className="rounded-lg border border-border bg-muted/20 p-3">
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className="mt-1 font-mono text-base font-semibold">{formatUsd(amount)}</p>
        </div>
      ))}
    </div>
  );
}
