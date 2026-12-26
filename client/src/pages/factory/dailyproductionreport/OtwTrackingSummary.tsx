import { formatQuantity } from "@/lib/formatNumber";
// Extracted from ./FactoryOtwTrackingTab.tsx
import { useOtwViewingAmount } from "./useOtwViewingAmount";
import { Package, Ship, Truck, DollarSign, Clock, Scale } from "lucide-react";
import { SummaryCard } from "../factoryotwtrackingtab/components/SummaryCard";
import { useFactoryOtwTrackingTabModel } from "./FactoryOtwTrackingTabModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

export function OtwTrackingSummary({ m }: { m: ReturnType<typeof useFactoryOtwTrackingTabModel> }) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const displayAmount = useOtwViewingAmount();
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 2xl:grid-cols-6">
      <SummaryCard
        label={t("factory-production.activeContainers")}
        value={m.otwContainers.length}
        icon={<Package className="h-5 w-5 text-primary" />}
        accent="bg-primary/10"
        helper={t("factory-production.currentlyTracked")}
      />
      <SummaryCard
        label={t("factory-production.inTransit")}
        value={m.inTransit}
        icon={<Truck className="h-5 w-5 text-chart-2" />}
        accent="bg-chart-2/10"
        helper={t("factory-production.arrived", { arrived: String(m.arrived) })}
      />
      <SummaryCard
        label={t("factory-production.delayed")}
        value={m.delayed}
        icon={<Clock className="h-5 w-5 text-destructive-soft-foreground" />}
        accent="bg-destructive-soft"
        helper={t("factory-production.pastEtaDate")}
      />
      <SummaryCard
        label={t("factory-production.totalWeight")}
        value={`${formatQuantity(Math.round(m.totalWeight))} KG`}
        icon={<Scale className="h-5 w-5 text-chart-4" />}
        accent="bg-chart-4/10"
        helper={t("factory-production.filteredContainers")}
      />
      {Object.entries(m.totalByCurrencyWithUsdBalance).map(([ccy, item]) => (
        <SummaryCard
          key={"total-" + ccy}
          label={
            ccy === "USD" ? t("factory-production.totalUsdBasis") : t("factory-production.total2", { ccy: String(ccy) })
          }
          value={displayAmount(ccy, item.symbol, item.amount)}
          icon={<DollarSign className="h-5 w-5 text-success-soft-foreground" />}
          accent="bg-success-soft"
          helper={ccy === "USD" ? t("factory-production.costFreightCommission") : t("factory-production.containerCost")}
        />
      ))}
      {Object.entries(m.freightByCurrency).map(([ccy, item]) => (
        <SummaryCard
          key={"freight-" + ccy}
          label={
            ccy === "USD"
              ? t("factory-production.freightUsdBasis")
              : t("factory-production.freight2", { ccy: String(ccy) })
          }
          value={displayAmount(ccy, item.symbol, item.amount)}
          icon={<Ship className="h-5 w-5 text-chart-3" />}
          accent="bg-chart-3/10"
          helper={t("factory-production.filteredContainers")}
        />
      ))}
    </div>
  );
}
