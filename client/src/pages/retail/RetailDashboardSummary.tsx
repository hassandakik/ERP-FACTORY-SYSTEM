// Extracted from ./RetailDashboard.tsx
import { useDisplayUsdNumberFormatter } from "@/hooks/use-display-usd-formatter";
import { AlertTriangle, Boxes, DollarSign, PackageCheck, PackageX, ShoppingCart, TrendingUp } from "lucide-react";
import { SummaryCard, quantity, type RetailDashboardData } from "./RetailDashboardRankingTable";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";

export function RetailDashboardSummary({ summary }: { summary?: RetailDashboardData["summary"] }) {
  const formatDisplayUsd = useDisplayUsdNumberFormatter();
  const { t } = useModuleTranslation(retailCatalog);
  return (
    <>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <SummaryCard
          title={t("retail.retailDashboard.revenue")}
          value={formatDisplayUsd(summary?.revenue ?? 0, 2)}
          subtitle={t("retail.netOfReturnsAnd")}
          icon={<DollarSign className="h-5 w-5" />}
        />
        <SummaryCard
          title="COGS"
          value={formatDisplayUsd(summary?.cogs ?? 0, 2)}
          subtitle={t("retail.saleTimeCostSnapshots")}
          icon={<ShoppingCart className="h-5 w-5" />}
        />
        <SummaryCard
          title={t("retail.retailDashboard.grossProfit")}
          value={formatDisplayUsd(summary?.gross_profit ?? 0, 2)}
          subtitle={t("retail.revenueMinusCogs")}
          icon={<TrendingUp className="h-5 w-5" />}
        />
        <SummaryCard
          title={t("retail.retailDashboard.inventoryValue")}
          value={formatDisplayUsd(summary?.inventory_value ?? 0, 2)}
          subtitle={t("retail.unitsOnHand", { quantity: quantity(summary?.inventory_quantity) })}
          icon={<PackageCheck className="h-5 w-5" />}
        />
      </div>

      <RetailInventorySummary summary={summary} />
    </>
  );
}

function RetailInventorySummary({ summary }: { summary?: RetailDashboardData["summary"] }) {
  const { t } = useModuleTranslation(retailCatalog);
  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      <SummaryCard
        title={t("retail.retailDashboard.products")}
        value={quantity(summary?.product_count)}
        subtitle={t("retail.variants2", { quantity: quantity(summary?.variant_count) })}
        icon={<Boxes className="h-5 w-5" />}
      />
      <SummaryCard
        title={t("retail.retailDashboard.unitsSold")}
        value={quantity(summary?.units_sold)}
        subtitle={t("retail.netUnitsInSelected")}
        icon={<ShoppingCart className="h-5 w-5" />}
      />
      <SummaryCard
        title={t("retail.retailDashboard.lowStock")}
        value={quantity(summary?.low_stock_count)}
        subtitle={t("retail.variantLocationRowsAt")}
        icon={<AlertTriangle className="h-5 w-5" />}
      />
      <SummaryCard
        title={t("retail.retailDashboard.outOfStock")}
        value={quantity(summary?.out_of_stock_count)}
        subtitle={t("retail.activeVariantsWithNo")}
        icon={<PackageX className="h-5 w-5" />}
      />
    </div>
  );
}
