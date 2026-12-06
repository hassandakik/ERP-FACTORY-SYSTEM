// Extracted from ./FactoryLocationInventoryProductTable.tsx
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Search, Eye, SlidersHorizontal, ChevronDown, ListFilter } from "lucide-react";
import type { SortField } from "./factorylocationinventory/types";
import { SearchField } from "@/components/ui/search-field";
import type { FactoryLocationInventoryModel } from "./FactoryLocationInventoryProductView";
import type { useFactoryMhdView } from "@/hooks/use-factory-mhd-view";
import type { createFactoryLocationProductRenderers } from "./FactoryLocationInventoryProductRenderers";
import type { createFactoryLocationProductMetrics } from "./factorylocationinventory/productMetrics";
import { activationProps } from "@/lib/keyboardActivation";

export function FactoryLocationInventoryProductToolbar({
  inventory,
  setCategorySearch,
  categorySearch,
  matchingCategoryNames,
  metrics,
}: {
  inventory: {
    inventory: FactoryLocationInventoryModel;
    metrics: ReturnType<typeof createFactoryLocationProductMetrics>;
    renderers: ReturnType<typeof createFactoryLocationProductRenderers>;
    mhd: ReturnType<typeof useFactoryMhdView>;
    categorySearch: string;
    setCategorySearch: (value: string) => void;
    matchingCategoryNames: string[];
  }["inventory"];
  setCategorySearch: (value: string) => void;
  categorySearch: string;
  matchingCategoryNames: string[];
  metrics: {
    inventory: FactoryLocationInventoryModel;
    metrics: ReturnType<typeof createFactoryLocationProductMetrics>;
    renderers: ReturnType<typeof createFactoryLocationProductRenderers>;
    mhd: ReturnType<typeof useFactoryMhdView>;
    categorySearch: string;
    setCategorySearch: (value: string) => void;
    matchingCategoryNames: string[];
  }["metrics"];
}) {
  return (
    <div className="inventory-toolbar flex flex-col gap-2 px-4 py-3 border-b bg-muted/20">
      <SearchField
        placeholder="Search product or article code..."
        value={inventory.productSearch}
        onValueChange={inventory.setProductSearch}
        className="inventory-search-input"
        data-testid="input-search-products"
      />
      <div className="flex items-center gap-2 flex-wrap">
        <Popover
          onOpenChange={(open) => {
            if (!open) setCategorySearch("");
          }}
        >
          <PopoverTrigger asChild>
            <Button
              variant="outline"
              size="sm"
              className="inventory-filter-button gap-1.5 h-8"
              data-testid="button-category-filter"
            >
              <ListFilter className="h-3.5 w-3.5" />
              {inventory.categoryFilter.length === 0
                ? "All Categories"
                : inventory.categoryFilter.length === 1
                  ? inventory.categoryFilter[0]
                  : `${inventory.categoryFilter.length} categories`}
              <ChevronDown className="h-3 w-3 opacity-50 ml-0.5" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-64 p-1" align="start">
            <div className="relative p-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
              <Input
                value={categorySearch}
                onChange={(event) => setCategorySearch(event.target.value)}
                placeholder="Search categories..."
                aria-label="Search categories"
                className="h-8 pl-8 text-xs"
                data-testid="input-search-categories"
              />
            </div>
            <div className="max-h-64 overflow-y-auto">
              <div
                className="flex items-center gap-2 px-2 py-1.5 rounded-xs cursor-pointer hover-elevate text-xs"
                {...activationProps(() => inventory.setCategoryFilter([]), { role: null })}
                data-testid="badge-category-all"
              >
                <Checkbox
                  checked={inventory.categoryFilter.length === 0}
                  onCheckedChange={() => inventory.setCategoryFilter([])}
                  className="h-3 w-3 shrink-0"
                />
                <span className="font-medium">All Categories</span>
              </div>
              <div className="border-t my-1" />
              {matchingCategoryNames.map((name) => (
                <div
                  key={name}
                  className="flex items-center gap-2 px-2 py-1.5 rounded-xs cursor-pointer hover-elevate text-xs"
                  {...activationProps(
                    () =>
                      inventory.setCategoryFilter((prev) =>
                        prev.includes(name) ? prev.filter((c) => c !== name) : [...prev, name]
                      ),
                    { role: null }
                  )}
                  data-testid={`badge-category-${name}`}
                >
                  <Checkbox
                    checked={inventory.categoryFilter.includes(name)}
                    onClick={(event) => event.stopPropagation()}
                    onCheckedChange={() =>
                      inventory.setCategoryFilter((prev) =>
                        prev.includes(name) ? prev.filter((c) => c !== name) : [...prev, name]
                      )
                    }
                    className="h-3 w-3 shrink-0"
                  />
                  <span className="truncate">{name}</span>
                </div>
              ))}
              {matchingCategoryNames.length === 0 && (
                <p className="px-2 py-3 text-xs text-muted-foreground text-center">No matching categories</p>
              )}
            </div>
            {inventory.categoryFilter.length > 0 && (
              <div className="border-t mt-1 pt-1">
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 w-full text-xs text-muted-foreground"
                  onClick={() => inventory.setCategoryFilter([])}
                >
                  Clear selection
                </Button>
              </div>
            )}
          </PopoverContent>
        </Popover>
        <div className="flex items-center gap-1">
          {(["name", "bales", "kg", "value"] as SortField[]).map((field) => (
            <Badge
              key={field}
              variant={inventory.prodSortField === field ? "default" : "outline"}
              className={`inventory-sort-chip cursor-pointer ${inventory.prodSortField === field ? "is-active" : ""}`}
              onClick={() => inventory.setProdSortField(field)}
              data-testid={`badge-sort-${field}`}
            >
              {field === "name" ? "Name" : field === "bales" ? "Bales" : field === "kg" ? "KG" : "Value"}
            </Badge>
          ))}
        </div>
        <Button
          variant="outline"
          size="icon"
          onClick={() => inventory.setProdSortDir((d) => (d === "asc" ? "desc" : "asc"))}
          data-testid="button-sort-dir"
        >
          {inventory.prodSortDir === "asc" ? "↑" : "↓"}
        </Button>
        {!inventory.proformaMode && (
          <Button
            variant={inventory.showZeroStock ? "default" : "outline"}
            size="sm"
            onClick={() => inventory.setShowZeroStock((v) => !v)}
            data-testid="button-show-zero-stock"
            className="gap-1.5"
          >
            <Eye className="h-4 w-4" />
            {inventory.showZeroStock ? "Hide zero" : "Show zero"}
          </Button>
        )}
        <Popover>
          <PopoverTrigger asChild>
            <Button
              variant="outline"
              size="sm"
              className="inventory-columns-button gap-1.5 ml-auto"
              data-testid="button-columns"
            >
              <SlidersHorizontal className="h-4 w-4" />
              Columns
              {inventory.hiddenColumns.size > 0 && (
                <Badge variant="secondary" className="ml-1 text-xs px-1 py-0">
                  {inventory.hiddenColumns.size}
                </Badge>
              )}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-48 p-3" align="end">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
              Show / Hide Columns
            </p>
            <div className="space-y-1">
              {[
                { key: "category", label: "Category" },
                { key: "avg_kg", label: "Avg KG/Bale" },
                ...(!inventory.hideSellingPrice
                  ? [
                      { key: "sell_price", label: "Sell Price" },
                      { key: "sell_value", label: "Sell Value" },
                      { key: "cost_price", label: "Cost Price" },
                      { key: "cost_value", label: "Cost Value" },
                    ]
                  : []),
                { key: "total_kg", label: "Total KG" },
                ...(!inventory.proformaMode ? [{ key: "actions", label: "Actions" }] : []),
              ].map(({ key, label }) => (
                <label key={key} className="flex items-center gap-2 py-0.5 cursor-pointer">
                  <Checkbox
                    checked={!inventory.hiddenColumns.has(key)}
                    onCheckedChange={() => metrics.toggleCol(key)}
                    data-testid={`checkbox-col-${key}`}
                  />
                  <span className="text-sm">{label}</span>
                </label>
              ))}
            </div>
          </PopoverContent>
        </Popover>
      </div>
    </div>
  );
}
