import { formatCount } from "@/lib/format";
// Extracted from ./StockGroupsView.tsx to keep that module under the source-size cap.
import { Layers, Package } from "lucide-react";
import { useStockGroupsViewState } from "./useStockGroupsViewState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog } from "@/i18n/catalog/location-inventory";

export function StockGroupStats({
  stockGroups,
  totalItems,
  totalQty,
  totalValue,
  canViewCost,
  formatAmount,
}: Pick<
  ReturnType<typeof useStockGroupsViewState>,
  "stockGroups" | "totalItems" | "totalQty" | "totalValue" | "canViewCost" | "formatAmount"
>) {
  const { tNode, t } = useModuleTranslation(locationInventoryCatalog);
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs" data-testid="stock-groups-summary">
      <span className="inline-flex h-10 items-center gap-2 rounded-xl border border-primary/20 bg-background/80 px-3 font-semibold shadow-sm dark:border-white/10 dark:bg-white/5">
        <Layers className="h-4 w-4 text-primary" />
        {stockGroups.length} {stockGroups.length === 1 ? t("location-inventory.group") : t("location-inventory.groups")}
      </span>
      <span className="inline-flex h-10 items-center gap-2 rounded-xl border border-primary/20 bg-background/80 px-3 font-semibold shadow-sm dark:border-white/10 dark:bg-white/5">
        <Package className="h-3 w-3" />
        {tNode("location-inventory.stockGroupsViewHeader.items", { totalItems })}
      </span>
      <span className="inline-flex h-10 items-center gap-2 rounded-xl border border-primary/20 bg-background/80 px-3 font-semibold shadow-sm dark:border-white/10 dark:bg-white/5">
        {tNode("location-inventory.stockGroupsViewHeader.blTotal", {
          floor: formatCount(Math.floor(totalQty)),
        })}
      </span>
      {canViewCost && (
        <span className="inline-flex h-10 items-center gap-2 rounded-xl border border-primary/20 bg-background/80 px-3 font-semibold shadow-sm dark:border-white/10 dark:bg-white/5">
          {tNode("location-inventory.stockGroupsViewHeader.totalValue", { totalValue: formatAmount(totalValue) })}
        </span>
      )}
    </div>
  );
}
