// Extracted from ./ProductionSummary.tsx
import { Package, Scale, Boxes, Warehouse } from "lucide-react";
import { StatCard } from "@/components/StatCard";
import { formatNumber } from "@/lib/format";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

export function ProductionSummaryKpiCards({
  totalBalesCount,
  totalWeightProduced,
  activeBatchCount,
  rawStockAvailable,
}: {
  totalBalesCount: number;
  totalWeightProduced: number;
  activeBatchCount: number;
  rawStockAvailable: number;
}) {
  const { t, tNode } = useModuleTranslation(factoryProductionCatalog);
  return (
    <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 sm:gap-4 lg:grid-cols-4">
      <StatCard
        compact
        icon={Package}
        title={t("factory-production.totalBalesProduced")}
        value={<span data-testid="text-total-bales">{formatNumber(totalBalesCount)}</span>}
      />
      <StatCard
        compact
        icon={Scale}
        tone="info"
        title={t("factory-production.totalWeightProduced")}
        value={
          <span data-testid="text-total-weight">
            {tNode("factory-production.kg16", { totalWeightProduced: formatNumber(totalWeightProduced) })}
          </span>
        }
      />
      <StatCard
        compact
        icon={Boxes}
        tone="success"
        title={t("factory-production.activeBatches")}
        value={<span data-testid="text-active-batches">{activeBatchCount}</span>}
      />
      <StatCard
        compact
        icon={Warehouse}
        tone="warning"
        title={t("factory-production.rawStockAvailable")}
        value={
          <span data-testid="text-raw-stock-available">
            {tNode("factory-production.kg17", { rawStockAvailable: formatNumber(rawStockAvailable) })}
          </span>
        }
      />
    </div>
  );
}
