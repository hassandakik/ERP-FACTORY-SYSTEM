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
  stockQueryEnabled?: boolean;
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
  stockQueryEnabled = false,
  showZeroStock,
  showNegativeStock,
  stock,
  filters,
  formatAmount,
  navigate,
}: AllItemsViewProps) {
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

  const renderInventoryTable = () => isLoading ? (
      <p role="status" className="py-8 text-center text-sm text-muted-foreground">
        Loading inventory...
      </p>
    ) : quantities.length > 0 && candidates.length === 0 ? (
      <p role="status" className="py-8 text-center text-sm text-muted-foreground">
        No items match the selected quantities
      </p>
    ) : (
      <InventoryTable
        stockQueryEnabled={stockQueryEnabled}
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
      <div className="flex items-center gap-3 text-sm text-muted-foreground flex-wrap">
        <span className="font-semibold text-foreground">{visibleItems.length}</span> Items
        <span className="text-muted-foreground">·</span>
        <span className="font-semibold text-foreground font-mono">
          {formatNumber((useHeaders ? totals.quantity : Math.floor(totals.quantity)), { maximumFractionDigits: 6 })}
        </span>{" "}
        BL total
        {canViewCost && (
          <>
            <span className="text-muted-foreground">·</span>
            <span className="font-semibold text-foreground">{formatAmount(totals.value)}</span> total value
          </>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <SearchField
          value={itemSearchTerm}
          onValueChange={(value) => {
            setItemSearchTerm(value);
            setSelectedRowIndex(0);
          }}
          placeholder="Search items by name..."
          wrapperClassName="min-w-0 flex-1 sm:max-w-sm"
          data-testid="input-all-item-search"
        />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant={quantities.length ? "secondary" : "outline"}
              data-testid="button-quantity-filter"
            >
              <Filter className="h-4 w-4" aria-hidden="true" />
              Quantity{quantities.length > 0 ? ` (${quantities.length})` : ""}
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
                {option === "negative" ? "Show negative" : option}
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
              Clear filter
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {useHeaders && headers.active && (
          <Button type="button" variant="outline" size="sm" onClick={headers.reset}>
            Clear column filters
          </Button>
        )}
        {useHeaders && (
          <RowsExportMenu
            title={`${locationName} displayed inventory (no cost)`}
            resource="erp.inventory"
            {...exportSheet}
            disabled={visibleItems.length === 0}
            data-testid="button-export-location-items-no-cost"
          />
        )}
      </div>
      {renderInventoryTable()}
    </>
  );
}
