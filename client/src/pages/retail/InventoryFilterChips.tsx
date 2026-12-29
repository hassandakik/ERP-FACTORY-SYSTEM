import { Button } from "@/components/ui/button";
import { RotateCcw, X } from "lucide-react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";
import { DEFAULT_RETAIL_STOCK_STATUS } from "./retailInventoryTypes";
import type { InventoryFilter } from "./retailInventoryFilterOptions";
import type { RetailCatalogState as State } from "./RetailCatalogItemParts";
export function ActiveFilterChips({
  state,
  active,
  apply,
  reset,
}: {
  state: State;
  active: InventoryFilter[];
  apply: (change: () => void) => void;
  reset: () => void;
}) {
  const { t, tNode } = useModuleTranslation(retailCatalog);
  return (
    <div className="flex flex-wrap items-center gap-2">
      {state.search.trim() && (
        <Button
          variant="outline"
          size="sm"
          className="max-w-full gap-1"
          onClick={() => apply(() => state.setSearch(""))}
        >
          <span className="truncate">{tNode("retail.retailInventoryFilters.search", { search: state.search })}</span>
          <X className="h-3 w-3 shrink-0" />
        </Button>
      )}
      {active.map((filter) => (
        <Button
          key={filter.label}
          variant="outline"
          size="sm"
          className="max-w-full gap-1"
          onClick={() => apply(() => filter.change(filter.defaultValue))}
        >
          <span className="truncate">
            {filter.options.find((option) => option.value === filter.value)?.label ?? filter.value}
          </span>
          <X className="h-3 w-3 shrink-0" />
        </Button>
      ))}
      {state.showArchived && (
        <Button size="sm" variant="outline" className="gap-1" onClick={() => apply(() => state.setShowArchived(false))}>
          {t("retail.retailInventoryFilters.archivedIncluded")}
          <X className="h-3 w-3" />
        </Button>
      )}
      <Button variant="ghost" size="sm" onClick={reset} className="gap-1 text-primary">
        <RotateCcw className="h-3.5 w-3.5" /> {t("retail.retailInventoryFilters.clearAll")}
      </Button>
    </div>
  );
}

export function StockToggle({ state, apply }: { state: State; apply: (change: () => void) => void }) {
  const { t } = useModuleTranslation(retailCatalog);
  const includesZeroStock = state.stockStatus === "all" || state.stockStatus === "out";
  return (
    <Button
      size="sm"
      variant={includesZeroStock ? "secondary" : "outline"}
      onClick={() => apply(() => state.setStockStatus(includesZeroStock ? DEFAULT_RETAIL_STOCK_STATUS : "all"))}
    >
      {includesZeroStock ? t("retail.hideZeroStockItems") : t("retail.showZeroStockItems")}
    </Button>
  );
}
