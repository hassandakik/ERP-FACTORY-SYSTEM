import { useMemo } from "react";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { buildLocationItemsExport } from "./locationItemHeaders";
import { useLocationItemHeaderFilters } from "./useLocationItemHeaderFilters";
import { Boxes, DollarSign, Gauge, Layers, Package, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { InventoryTable } from "./InventoryTable";
import type { StockGroupSummary } from "./locationInventoryTypes";
import type { AuthMe } from "@shared/apiTypes";
import type { LocationStock } from "./useLocationStock";
import type { LocationItemFilters } from "./AllItemsView";
import { SearchField } from "@/components/ui/search-field";
import { SectionHeading } from "@/components/ui/section-heading";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog } from "@/i18n/catalog/location-inventory";

interface StockGroupItemsViewProps {
  stockQueryEnabled?: boolean;
  selectedGroup: StockGroupSummary;
  locationId: number;
  locationName: string;
  posUser?: AuthMe;
  stock: Pick<
    LocationStock,
    "canViewCost" | "filteredStockItems" | "showMovement" | "openingInventoryMap" | "inventory"
  >;
  filters: LocationItemFilters & {
    itemCategoryFilter: string[];
    setItemCategoryFilter: (v: string[]) => void;
  };
  formatAmount: (v: number) => string;
  setArchiveDialogOpen: (v: boolean) => void;
  /** False for read-only roles: hides Archive Group. */
  canChangeExistingRecords?: boolean;
  categoriesList: { id: number; name: string; active: boolean }[];
  navigate: (path: string) => void;
}

const CATEGORY_TRIGGER_CLASS = "h-10 w-full rounded-xl border-border/70 bg-background/80 shadow-sm sm:w-56";

export function StockGroupItemsView({
  stockQueryEnabled = false,
  selectedGroup,
  locationId,
  locationName,
  posUser,
  stock,
  filters,
  formatAmount,
  setArchiveDialogOpen,
  canChangeExistingRecords = true,
  categoriesList,
  navigate,
}: StockGroupItemsViewProps) {
  const { t, tNode } = useModuleTranslation(locationInventoryCatalog);

  const { canViewCost, filteredStockItems, showMovement, openingInventoryMap, inventory } = stock;
  const { itemSearchTerm, setItemSearchTerm, itemCategoryFilter, setItemCategoryFilter } = filters;
  const { selectedRowIndex, setSelectedRowIndex } = filters;
  const resetSelection = () => setSelectedRowIndex(0);
  const headers = useLocationItemHeaderFilters(filteredStockItems, locationId, resetSelection);
  const visibleItems = showMovement ? filteredStockItems : headers.filtered;
  const exportSheet = useMemo(() => buildLocationItemsExport(visibleItems), [visibleItems]);
  return (
    <>
      {/* Group identity and restricted actions */}
      <section
        className="relative isolate overflow-hidden rounded-2xl border border-violet-200/70 bg-blue-50 px-4 py-4 shadow-sm dark:border-violet-400/20 dark:bg-blue-950/40 sm:px-5"
        aria-label={t("location-inventory.selectedStockGroup")}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -end-10 -top-24 h-52 w-72 rounded-full bg-violet-400/10 blur-3xl dark:bg-violet-500/20"
        />
        <div className="relative flex flex-wrap items-center gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-violet-300/40 bg-violet-500/10 text-violet-700 shadow-sm dark:border-violet-400/25 dark:bg-violet-400/20 dark:text-violet-200">
            <Layers className="h-6 w-6" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-violet-700/80 dark:text-violet-300/80">
              {t("location-inventory.stockGroup")}
            </p>
            <SectionHeading className="truncate" data-testid="stock-group-title">
              {selectedGroup.groupName}
            </SectionHeading>
            <p className="text-xs text-muted-foreground">
              {tNode("location-inventory.itemsBlTotal", {
                itemCount: selectedGroup.itemCount.toLocaleString(),
                floor: Math.floor(selectedGroup.totalQuantity).toLocaleString(),
              })}
            </p>
          </div>
          {!posUser && canChangeExistingRecords && (
            <Button
              variant="outline"
              size="sm"
              className="ms-auto h-9 gap-1.5 rounded-xl border-destructive-soft-border bg-background/70 text-destructive-soft-foreground shadow-sm hover:bg-destructive-soft dark:bg-rose-950/20"
              onClick={() => setArchiveDialogOpen(true)}
              data-testid="button-archive-group"
            >
              <Trash2 className="h-4 w-4" /> {t("location-inventory.archiveGroup")}
            </Button>
          )}
        </div>
      </section>

      {/* KPI tiles respect the same cost visibility capability as the table */}
      <StockGroupSummaryTiles selectedGroup={selectedGroup} canViewCost={canViewCost} formatAmount={formatAmount} />

      {/* Search + category */}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-border/70 bg-card/80 p-3 shadow-sm sm:p-3.5">
        <SearchField
          placeholder={t("location-inventory.searchItemsByName")}
          value={itemSearchTerm}
          onValueChange={(value) => {
            setItemSearchTerm(value);
            resetSelection();
          }}
          wrapperClassName="min-w-[180px] flex-1 sm:max-w-md"
          className="h-10 rounded-xl border-border/70 bg-background/80 shadow-sm focus-visible:ring-violet-400/50"
          data-testid="input-item-search"
        />
        <Select
          value={itemCategoryFilter[0] || "all"}
          onValueChange={(v) => {
            setItemCategoryFilter(v === "all" ? [] : [v]);
            resetSelection();
          }}
        >
          <SelectTrigger aria-label={t("location-inventory.category")} className={CATEGORY_TRIGGER_CLASS}>
            <SelectValue placeholder={t("location-inventory.allCategories")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("location-inventory.allCategories")}</SelectItem>
            <SelectItem value="none">{t("location-inventory.uncategorized")}</SelectItem>
            {categoriesList.map((cat) => (
              <SelectItem key={cat.id} value={String(cat.id)}>
                {cat.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {!showMovement && headers.active && (
          <Button type="button" variant="outline" size="sm" onClick={headers.reset}>
            {t("location-inventory.clearColumnFilters")}
          </Button>
        )}
        {!showMovement && !posUser && (
          <RowsExportMenu
            title={t("location-inventory.stockGroupItemsView.displayedInventoryNoCost", {
              locationName: String(locationName),
              groupName: String(selectedGroup.groupName),
            })}
            resource="erp.inventory"
            {...exportSheet}
            disabled={visibleItems.length === 0}
            data-testid="button-export-stock-group-items-no-cost"
          />
        )}
      </div>

      <InventoryTable
        stockQueryEnabled={stockQueryEnabled}
        filteredStockItems={visibleItems}
        renderColumnHeader={showMovement ? undefined : headers.render}
        filteredLabel={!showMovement && (headers.narrowed || !!itemSearchTerm || itemCategoryFilter.length > 0)}
        showMovement={showMovement}
        openingInventoryMap={openingInventoryMap}
        selectedRowIndex={selectedRowIndex}
        setSelectedRowIndex={setSelectedRowIndex}
        navigate={navigate}
        formatAmount={formatAmount}
        canViewCost={canViewCost}
        itemSearchTerm={itemSearchTerm}
        inventory={inventory}
        selectedGroup={selectedGroup}
      />
    </>
  );
}

function StockGroupSummaryTiles({
  selectedGroup,
  canViewCost,
  formatAmount,
}: {
  selectedGroup: StockGroupSummary;
  canViewCost: boolean;
  formatAmount: StockGroupItemsViewProps["formatAmount"];
}) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  return (
    <div
      className={canViewCost ? "grid grid-cols-2 gap-3 xl:grid-cols-4" : "grid grid-cols-2 gap-3"}
      aria-label={t("location-inventory.groupInventorySummary")}
    >
      <div className="flex min-w-0 items-center gap-3 rounded-2xl border border-blue-200/70 bg-blue-50 p-3 shadow-sm dark:border-blue-400/25 dark:bg-blue-950/60 sm:p-4">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-500/15 text-blue-700 dark:text-blue-300">
          <Package className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-xs font-medium text-muted-foreground">
            {t("location-inventory.stockGroupItemsView.items")}
          </p>
          <p className="truncate text-xl font-bold tabular-nums sm:text-2xl">
            {selectedGroup.itemCount.toLocaleString()}
          </p>
        </div>
      </div>
      <div className="flex min-w-0 items-center gap-3 rounded-2xl border border-violet-200/70 bg-blue-50 p-3 shadow-sm dark:border-violet-400/25 dark:bg-blue-950/60 sm:p-4">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-500/15 text-violet-700 dark:text-violet-300">
          <Boxes className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-xs font-medium text-muted-foreground">{t("location-inventory.totalBl")}</p>
          <p className="truncate text-xl font-bold tabular-nums sm:text-2xl">
            {Math.floor(selectedGroup.totalQuantity).toLocaleString()} <span className="text-sm font-medium">BL</span>
          </p>
        </div>
      </div>
      {canViewCost && (
        <>
          <div className="flex min-w-0 items-center gap-3 rounded-2xl border border-emerald-200/70 bg-emerald-50 p-3 shadow-sm dark:border-emerald-400/25 dark:bg-emerald-950/60 sm:p-4">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-success-soft text-success-soft-foreground">
              <DollarSign className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-medium text-muted-foreground">
                {t("location-inventory.stockGroupItemsView.totalValue")}
              </p>
              <p
                className="truncate text-lg font-bold tabular-nums sm:text-xl"
                title={formatAmount(selectedGroup.totalValue)}
              >
                {formatAmount(selectedGroup.totalValue)}
              </p>
            </div>
          </div>
          <div className="flex min-w-0 items-center gap-3 rounded-2xl border border-amber-200/70 bg-amber-50 p-3 shadow-sm dark:border-amber-400/25 dark:bg-amber-950/50 sm:p-4">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-warning-soft text-warning-soft-foreground">
              <Gauge className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-medium text-muted-foreground">{t("location-inventory.avgRateBl")}</p>
              <p className="truncate text-lg font-bold tabular-nums sm:text-xl">
                {formatAmount(selectedGroup.averageRate)}
              </p>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
