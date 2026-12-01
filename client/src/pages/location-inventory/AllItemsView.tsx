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
import type { InventoryItem } from "./locationInventoryTypes";
import {
  filterLocationInventoryItems,
  quantityFilterOptions,
  type QuantityFilter,
} from "./locationInventoryQuantityFilter";

interface AllItemsViewProps {
  stockQueryEnabled?: boolean;
  showZeroStock: boolean;
  showNegativeStock: boolean;
  isLoading: boolean;
  canViewCost: boolean;
  formatAmount: (v: number) => string;
  itemSearchTerm: string;
  setItemSearchTerm: (v: string) => void;
  allItemsFiltered: InventoryItem[];
  showMovement: boolean;
  openingInventoryMap: Map<number, number>;
  selectedRowIndex: number;
  setSelectedRowIndex: (v: number) => void;
  navigate: (path: string) => void;
  inventory: InventoryItem[];
}

export function AllItemsView({
  stockQueryEnabled = false,
  showZeroStock,
  showNegativeStock,
  isLoading,
  canViewCost,
  formatAmount,
  itemSearchTerm,
  setItemSearchTerm,
  allItemsFiltered,
  showMovement,
  openingInventoryMap,
  selectedRowIndex,
  setSelectedRowIndex,
  navigate,
  inventory,
}: AllItemsViewProps) {
  const [quantities, setQuantities] = useState<QuantityFilter[]>([]);
  const visibleItems = useMemo(
    () => filterLocationInventoryItems(allItemsFiltered, quantities, showZeroStock, showNegativeStock),
    [allItemsFiltered, quantities, showZeroStock, showNegativeStock]
  );
  const totals = useMemo(
    () =>
      visibleItems.reduce(
        (sum, item) => {
          const quantity = Number(item.quantity);
          sum.quantity += quantity;
          sum.value += quantity * Number(item.averageRate || "0");
          return sum;
        },
        { quantity: 0, value: 0 }
      ),
    [visibleItems]
  );

  const changeQuantity = (option: QuantityFilter, checked: boolean) => {
    setQuantities((previous) => (checked ? [...previous, option] : previous.filter((value) => value !== option)));
    setSelectedRowIndex(0);
  };

  return (
    <>
      {/* Stats for the displayed rows */}
      <div className="flex items-center gap-3 text-sm text-muted-foreground flex-wrap">
        <span className="font-semibold text-foreground">{visibleItems.length}</span> Items
        <span className="text-muted-foreground">·</span>
        <span className="font-semibold text-foreground font-mono">
          {Math.floor(totals.quantity).toLocaleString()}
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
      </div>

      {isLoading ? (
        <p role="status" className="py-8 text-center text-sm text-muted-foreground">
          Loading inventory...
        </p>
      ) : quantities.length > 0 && visibleItems.length === 0 ? (
        <p role="status" className="py-8 text-center text-sm text-muted-foreground">
          No items match the selected quantities
        </p>
      ) : (
        <InventoryTable
          stockQueryEnabled={stockQueryEnabled}
          filteredStockItems={visibleItems}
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
      )}
    </>
  );
}
