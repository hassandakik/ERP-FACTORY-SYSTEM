import { AlertTriangle, DollarSign, Layers, TrendingUp } from "lucide-react";
import { StatCard } from "@/components/StatCard";
import { formatCount } from "@/lib/format";
import type { FactoryLocationInventoryModel } from "./BreakdownStatCard";
import type { createFactoryLocationProductMetrics } from "./productMetrics";

interface InventoryValueCardsProps {
  inventory: FactoryLocationInventoryModel;
  metrics: ReturnType<typeof createFactoryLocationProductMetrics>;
}

/** Lost bales, categories, and the cost and sell value of one location's stock. */
export function InventoryValueCards({ inventory, metrics }: InventoryValueCardsProps) {
  return (
    <>
      {!inventory.proformaMode && (
        <StatCard
          compact
          className="inventory-stat-card"
          icon={<AlertTriangle className="h-4 w-4 text-amber-400" />}
          title="Lost Bales"
          value={formatCount(inventory.activeInventoryData.reduce((sum, product) => sum + (product.lostCount ?? 0), 0))}
          hint="Included in total bales and values; not available for loading"
          tone="warning"
        />
      )}
      <StatCard
        compact
        className="inventory-stat-card inventory-kpi-categories"
        icon={<Layers className="h-4 w-4 text-purple-400" />}
        title="Categories"
        value={String(inventory.categoryGroups.length)}
        hint={`${inventory.activeInventoryData.length} products total`}
        tone="chart-3"
      />
      {!inventory.hideAvgCost && (
        <StatCard
          compact
          className="inventory-stat-card inventory-kpi-cost"
          icon={<DollarSign className="h-4 w-4 text-amber-400" />}
          title="Cost Value"
          value={inventory.formatAmount(metrics.statsCostValue)}
          hint="production price basis"
          tone="warning"
        />
      )}
      {!inventory.hideSellingPrice && (
        <StatCard
          compact
          className="inventory-stat-card inventory-kpi-selling"
          icon={<TrendingUp className="h-4 w-4 text-green-400" />}
          title="Sell Value"
          value={inventory.formatAmount(metrics.statsSellValue)}
          hint="at current selling price"
          tone="success"
        />
      )}
    </>
  );
}
