import { AlertTriangle, DollarSign, Layers, TrendingUp } from "lucide-react";
import { StatCard } from "@/components/StatCard";
import { formatCount } from "@/lib/format";
import type { FactoryLocationInventoryModel } from "./BreakdownStatCard";
import type { createFactoryLocationProductMetrics } from "./productMetrics";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

interface InventoryValueCardsProps {
  inventory: FactoryLocationInventoryModel;
  metrics: ReturnType<typeof createFactoryLocationProductMetrics>;
}

/** Lost bales, categories, and the cost and sell value of one location's stock. */
export function InventoryValueCards({ inventory, metrics }: InventoryValueCardsProps) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <>
      {!inventory.proformaMode && (
        <StatCard
          compact
          className="inventory-stat-card"
          icon={AlertTriangle}
          title={t("factory-stock.lostBales")}
          value={formatCount(inventory.activeInventoryData.reduce((sum, product) => sum + (product.lostCount ?? 0), 0))}
          hint={t("factory-stock.includedInTotalBales")}
          tone="warning"
        />
      )}
      <StatCard
        compact
        className="inventory-stat-card inventory-kpi-categories"
        icon={Layers}
        title={t("factory-stock.categories2")}
        value={String(inventory.categoryGroups.length)}
        hint={t("factory-stock.productsTotal", { count: String(inventory.activeInventoryData.length) })}
        tone="chart-3"
      />
      {!inventory.hideAvgCost && (
        <StatCard
          compact
          className="inventory-stat-card inventory-kpi-cost"
          icon={DollarSign}
          title={t("factory-stock.costValue")}
          value={inventory.formatAmount(metrics.statsCostValue)}
          hint={t("factory-stock.productionPriceBasis")}
          tone="warning"
        />
      )}
      {!inventory.hideSellingPrice && (
        <StatCard
          compact
          className="inventory-stat-card inventory-kpi-selling"
          icon={TrendingUp}
          title={t("factory-stock.sellValue2")}
          value={inventory.formatAmount(metrics.statsSellValue)}
          hint={t("factory-stock.atCurrentSellingPrice")}
          tone="success"
        />
      )}
    </>
  );
}
