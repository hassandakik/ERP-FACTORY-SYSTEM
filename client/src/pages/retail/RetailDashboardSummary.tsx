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
          subtitle="Net of returns and cancellations"
          icon={<DollarSign className="h-5 w-5" />}
        />
        <SummaryCard
          title="COGS"
          value={formatDisplayUsd(summary?.cogs ?? 0, 2)}
          subtitle="Sale-time cost snapshots"
          icon={<ShoppingCart className="h-5 w-5" />}
        />
        <SummaryCard
          title={t("retail.retailDashboard.grossProfit")}
          value={formatDisplayUsd(summary?.gross_profit ?? 0, 2)}
          subtitle="Revenue minus COGS"
          icon={<TrendingUp className="h-5 w-5" />}
        />
        <SummaryCard
          title={t("retail.retailDashboard.inventoryValue")}
          value={formatDisplayUsd(summary?.inventory_value ?? 0, 2)}
          subtitle={`${quantity(summary?.inventory_quantity)} units on hand`}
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
        subtitle={`${quantity(summary?.variant_count)} variants`}
        icon={<Boxes className="h-5 w-5" />}
      />
      <SummaryCard
        title={t("retail.retailDashboard.unitsSold")}
        value={quantity(summary?.units_sold)}
        subtitle="Net units in selected period"
        icon={<ShoppingCart className="h-5 w-5" />}
      />
      <SummaryCard
        title={t("retail.retailDashboard.lowStock")}
        value={quantity(summary?.low_stock_count)}
        subtitle="Variant/location rows at threshold"
        icon={<AlertTriangle className="h-5 w-5" />}
      />
      <SummaryCard
        title={t("retail.retailDashboard.outOfStock")}
        value={quantity(summary?.out_of_stock_count)}
        subtitle="Active variants with no stock"
        icon={<PackageX className="h-5 w-5" />}
      />
    </div>
  );
}
