import type { StockMovementItem } from "./locationInventoryTypes";
import { useMemo, useState } from "react";
import { Filter } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SearchField } from "@/components/ui/search-field";
import { InventoryTable } from "./InventoryTable";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { buildLocationItemsExport, readLocationQuantity } from "./locationItemHeaders";
import { useLocationItemHeaderFilters } from "./useLocationItemHeaderFilters";
import type { LocationStock } from "./useLocationStock";
import {
  filterLocationInventoryItems,
  quantityFilterOptions,
  type QuantityFilter,
} from "./locationInventoryQuantityFilter";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog } from "@/i18n/catalog/location-inventory";

/** Item search and the keyboard-selected row, shared by the item views. */
export interface LocationItemFilters {
  itemSearchTerm: string;
  setItemSearchTerm: (v: string) => void;
  selectedRowIndex: number;
  setSelectedRowIndex: (v: number) => void;
}

interface AllItemsViewProps {
  locationId: number;
  locationName: string;
  openMovement?: (item: StockMovementItem) => void;
  showZeroStock: boolean;
  showNegativeStock: boolean;
  stock: Pick<
    LocationStock,
    "activeInventoryLoading" | "canViewCost" | "allItemsFiltered" | "showMovement" | "openingInventoryMap" | "inventory"
  >;
  filters: LocationItemFilters;
  formatAmount: (v: number) => string;
  navigate: (path: string) => void;
}

export function AllItemsView({
  locationId,
  locationName,
  openMovement,
  showZeroStock,
  showNegativeStock,
  stock,
  filters,
  formatAmount,
  navigate,
}: AllItemsViewProps) {
  const { t } = useModuleTranslation(locationInventoryCatalog);

  const { activeInventoryLoading: isLoading, canViewCost, allItemsFiltered, showMovement } = stock;
  const { openingInventoryMap, inventory } = stock;
  const { itemSearchTerm, setItemSearchTerm, selectedRowIndex, setSelectedRowIndex } = filters;
  const [quantities, setQuantities] = useState<QuantityFilter[]>([]);
  const candidates = useMemo(
    () => filterLocationInventoryItems(allItemsFiltered, quantities, showZeroStock, showNegativeStock),
    [allItemsFiltered, quantities, showZeroStock, showNegativeStock]
  );
  const headers = useLocationItemHeaderFilters(candidates, locationId, () => setSelectedRowIndex(0));
  const useHeaders = !showMovement && !isLoading;
  const visibleItems = useHeaders ? headers.filtered : candidates;
  const exportSheet = useMemo(() => buildLocationItemsExport(visibleItems), [visibleItems]);
  const totals = useMemo(
    () =>
      visibleItems.reduce(
        (sum, item) => {
          const quantity = useHeaders ? (readLocationQuantity(item) ?? 0) : Number(item.quantity);
          sum.quantity += quantity;
          sum.value += quantity * Number(item.averageRate || "0");
          return sum;
        },
        { quantity: 0, value: 0 }
      ),
    [visibleItems, useHeaders]
  );

  const changeQuantity = (option: QuantityFilter, checked: boolean) => {
    setQuantities((previous) => (checked ? [...previous, option] : previous.filter((value) => value !== option)));
    setSelectedRowIndex(0);
  };

  const renderInventoryResults = () =>
    isLoading ? (
      <p role="status" className="py-8 text-center text-sm text-muted-foreground">
        {t("location-inventory.loadingInventory")}
      </p>
    ) : quantities.length > 0 && candidates.length === 0 ? (
      <p role="status" className="py-8 text-center text-sm text-muted-foreground">
        {t("location-inventory.noItemsMatchTheSelectedQuantities")}
      </p>
    ) : (
      <InventoryTable
        openMovement={openMovement}
        filteredStockItems={visibleItems}
        renderColumnHeader={useHeaders ? headers.render : undefined}
        filteredLabel={useHeaders && (headers.narrowed || quantities.length > 0)}
        showMovement={showMovement}
        openingInventoryMap={openingInventoryMap}
        selectedRowIndex={selectedRowIndex}
        setSelectedRowIndex={setSelectedRowIndex}
        navigate={navigate}
        formatAmount={formatAmount}
        canViewCost={canViewCost}
        itemSearchTerm={itemSearchTerm}
        inventory={inventory}
        selectedGroup={null}
      />
    );
  return (
    <>
      {/* Stats for the displayed rows */}
      <AllItemsTotals
        itemCount={visibleItems.length}
        totals={totals}
        useHeaders={useHeaders}
        canViewCost={canViewCost}
        formatAmount={formatAmount}
      />

      <div className="flex flex-wrap items-center gap-2">
        <SearchItemsByNameSection
          itemSearchTerm={itemSearchTerm}
          setItemSearchTerm={setItemSearchTerm}
          setSelectedRowIndex={setSelectedRowIndex}
        />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant={quantities.length ? "secondary" : "outline"}
              data-testid="button-quantity-filter"
            >
              <Filter className="h-4 w-4" aria-hidden="true" />
              {t("location-inventory.quantity")}
              {quantities.length > 0 ? ` (${quantities.length})` : ""}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="min-w-40">
            {quantityFilterOptions.map((option) => (
              <DropdownMenuCheckboxItem
                key={option}
                checked={quantities.includes(option)}
                onCheckedChange={(checked) => changeQuantity(option, checked)}
                onSelect={(event) => event.preventDefault()}
              >
                {option === "negative" ? t("location-inventory.showNegative") : option}
              </DropdownMenuCheckboxItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              disabled={quantities.length === 0}
              onSelect={() => {
                setQuantities([]);
                setSelectedRowIndex(0);
              }}
            >
              {t("location-inventory.clearFilter")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {useHeaders && headers.active && (
          <Button type="button" variant="outline" size="sm" onClick={headers.reset}>
            {t("location-inventory.clearColumnFilters")}
          </Button>
        )}
        {useHeaders && (
          <RowsExportMenu
            title={t("location-inventory.allItemsView.displayedInventoryNoCost", {
              locationName,
            })}
            resource="erp.inventory"
            {...exportSheet}
            disabled={visibleItems.length === 0}
            data-testid="button-export-location-items-no-cost"
          />
        )}
      </div>
      {renderInventoryResults()}
    </>
  );
}

function SearchItemsByNameSection({
  itemSearchTerm,
  setItemSearchTerm,
  setSelectedRowIndex,
}: {
  itemSearchTerm: string;
  setItemSearchTerm: (v: string) => void;
  setSelectedRowIndex: (v: number) => void;
}) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  return (
    <SearchField
      value={itemSearchTerm}
      onValueChange={(value) => {
        setItemSearchTerm(value);
        setSelectedRowIndex(0);
      }}
      placeholder={t("location-inventory.searchItemsByName")}
      wrapperClassName="min-w-0 flex-1 sm:max-w-sm"
      data-testid="input-all-item-search"
    />
  );
}

function AllItemsTotals({
  itemCount,
  totals,
  useHeaders,
  canViewCost,
  formatAmount,
}: {
  itemCount: number;
  totals: { quantity: number; value: number };
  useHeaders: boolean;
  canViewCost: boolean;
  formatAmount: AllItemsViewProps["formatAmount"];
}) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  return (
    <div className="flex items-center gap-3 text-sm text-muted-foreground flex-wrap">
      <span className="font-semibold text-foreground">{itemCount}</span> {t("location-inventory.allItemsView.items")}
      <span className="text-muted-foreground">·</span>
      <span className="font-semibold text-foreground font-mono">
        {formatNumber(useHeaders ? totals.quantity : Math.floor(totals.quantity), { maximumFractionDigits: 6 })}
      </span>{" "}
      {t("location-inventory.allItemsView.blTotal")}
      {canViewCost && (
        <>
          <span className="text-muted-foreground">·</span>
          <span className="font-semibold text-foreground">{formatAmount(totals.value)}</span>{" "}
          {t("location-inventory.allItemsView.totalValue")}
        </>
      )}
    </div>
  );
}
