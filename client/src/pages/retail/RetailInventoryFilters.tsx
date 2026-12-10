import { useState } from "react";
import { Grid2X2, List, RotateCcw, SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import {
  DEFAULT_RETAIL_STOCK_STATUS,
  compareRetailSizes,
  type RetailPhotoStatus,
  type RetailPriceStatus,
  type RetailCatalogSort,
} from "./retailInventoryTypes";
import type { useRetailInventoryState } from "./useRetailInventoryState";
import { EMPTY_RECEIPT_FILTERS, RetailReceiptFilterFields } from "./RetailReceiptFilterFields";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";

type State = ReturnType<typeof useRetailInventoryState>;
type Option = { value: string; label: string };
const stockOptions = [
  { value: "all", label: "All stock" },
  { value: "in", label: "In stock" },
  { value: "low", label: "Low stock" },
  { value: "out", label: "Out of stock" },
];
const photoOptions = [
  { value: "all", label: "All photos" },
  { value: "with", label: "With photo" },
  { value: "without", label: "No photo" },
];
const priceOptions = [
  { value: "all", label: "All prices" },
  { value: "priced", label: "Priced" },
  { value: "unpriced", label: "Unpriced" },
];
const sortOptions = [
  { value: "newest", label: "Newest first" },
  { value: "name", label: "Product name A–Z" },
  { value: "brand", label: "Brand A–Z" },
];

function FilterSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: Option[];
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-xs font-medium text-muted-foreground">
      {label}
      <select
        className="h-11 w-full min-w-0 rounded-lg border bg-background px-2.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-label={label}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function RetailInventoryFilters({
  state,
  view,
  onView,
}: {
  state: State;
  view: "grid" | "table";
  onView: (view: "grid" | "table") => void;
}) {
  const { t, tNode } = useModuleTranslation(retailCatalog);

  const [mobileOpen, setMobileOpen] = useState(false);
  const apply = (change: () => void) => {
    state.setPage(1);
    change();
  };
  const reset = () =>
    apply(() => {
      state.setSearch("");
      state.setLocationId("");
      state.setCategoryKey(null);
      state.setExpandedBrandKey(null);
      state.setColor("");
      state.setSize("");
      state.setStockStatus(DEFAULT_RETAIL_STOCK_STATUS);
      state.setPhotoStatus("all");
      state.setPriceStatus("all");
      state.setShowArchived(false);
      state.setSort("newest");
      state.setReceiptFilters?.(EMPTY_RECEIPT_FILTERS);
    });
  const brandKeys = new Set(state.filterFacets?.brandKeys ?? []);
  const brands = [
    { value: "", label: "All brands" },
    ...(brandKeys.has("none") ? [{ value: "none", label: "Other / No Brand" }] : []),
    ...state.brands
      .filter((brand) => !brand.isNoBrand && brandKeys.has(String(brand.id)))
      .map((brand) => ({ value: String(brand.id), label: brand.name })),
  ];
  const categories = [
    { value: "", label: "All categories" },
    ...(state.filterFacets?.hasUncategorized ? [{ value: "__uncategorized__", label: "Uncategorized" }] : []),
    ...Array.from(new Map(state.categories.map((category) => [category.trim().toLowerCase(), category])).entries()).map(
      ([value, label]) => ({ value, label })
    ),
  ];
  const locationOptions = [
    { value: "", label: "All locations" },
    ...state.locations.map((location) => ({ value: String(location.id), label: location.name })),
  ];
  const values = (all: string, entries: string[]) => [
    { value: "", label: all },
    ...entries.map((entry) => ({ value: entry, label: entry })),
  ];
  const filters = [
    {
      label: "Location",
      value: state.locationId,
      options: locationOptions,
      change: state.setLocationId,
      defaultValue: "",
    },
    {
      label: "Brand",
      value: state.expandedBrandKey ?? "",
      options: brands,
      change: (v: string) => state.setExpandedBrandKey(v || null),
      defaultValue: "",
    },
    {
      label: "Category",
      value: state.categoryKey ?? "",
      options: categories,
      change: (v: string) => state.setCategoryKey(v || null),
      defaultValue: "",
    },
    {
      label: "Color",
      value: state.color,
      options: values("All colors", state.colors),
      change: state.setColor,
      defaultValue: "",
    },
    {
      label: "Size",
      value: state.size,
      options: values("All sizes", [...state.sizes].sort(compareRetailSizes)),
      change: state.setSize,
      defaultValue: "",
    },
    {
      label: "Stock status",
      value: state.stockStatus,
      options: stockOptions,
      change: state.setStockStatus,
      defaultValue: DEFAULT_RETAIL_STOCK_STATUS,
    },
    {
      label: "Photos",
      value: state.photoStatus,
      options: photoOptions,
      change: (v: string) => state.setPhotoStatus(v as RetailPhotoStatus),
      defaultValue: "all",
    },
    {
      label: "Selling price",
      value: state.priceStatus,
      options: priceOptions,
      change: (v: string) => state.setPriceStatus(v as RetailPriceStatus),
      defaultValue: "all",
    },
  ];
  const includesZeroStock = state.stockStatus === "all" || state.stockStatus === "out";
  const active = filters.filter((filter) => filter.value !== filter.defaultValue);
  const receiptFilters = state.receiptFilters ?? EMPTY_RECEIPT_FILTERS;
  const hasReceiptFilters = Object.values(receiptFilters).some(Boolean);
  const count =
    active.length + Number(Boolean(state.search.trim())) + Number(state.showArchived) + Number(hasReceiptFilters);
  return (
    <section
      className="space-y-3 rounded-xl border bg-card p-3 sm:p-4"
      aria-label={t("retail.retailInventoryFilters.inventoryFilters")}
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <SearchField
          placeholder={t("retail.retailInventoryFilters.searchProductSkuBarcodeBrand")}
          aria-label={t("retail.retailInventoryFilters.searchRetailInventory")}
          value={state.search}
          onValueChange={(value) => apply(() => state.setSearch(value))}
          className="h-11 rounded-lg"
          wrapperClassName="min-w-0 flex-1"
        />
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            className="h-11 flex-1 lg:hidden"
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((open) => !open)}
          >
            <SlidersHorizontal className="me-2 h-4 w-4" /> {t("retail.retailInventoryFilters.filters")}
            {count ? " (" + count + ")" : ""}
          </Button>
          <div
            className="ms-auto inline-flex rounded-lg border p-1"
            aria-label={t("retail.retailInventoryFilters.catalogView")}
          >
            <Button
              size="sm"
              variant={view === "grid" ? "secondary" : "ghost"}
              aria-pressed={view === "grid"}
              onClick={() => onView("grid")}
              className="h-9 gap-1"
            >
              <Grid2X2 className="h-4 w-4" /> {t("retail.retailInventoryFilters.grid")}
            </Button>
            <Button
              size="sm"
              variant={view === "table" ? "secondary" : "ghost"}
              aria-pressed={view === "table"}
              onClick={() => onView("table")}
              className="h-9 gap-1"
            >
              <List className="h-4 w-4" /> {t("retail.retailInventoryFilters.table")}
            </Button>
          </div>
        </div>
      </div>
      <div className={cn("grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4", mobileOpen ? "grid" : "hidden", "lg:grid")}>
        {filters.map((filter) => (
          <FilterSelect
            key={filter.label}
            label={filter.label}
            value={filter.value}
            options={filter.options}
            onChange={(value) => apply(() => filter.change(value))}
          />
        ))}
        <FilterSelect
          label={t("retail.retailInventoryFilters.sortBy")}
          value={state.sort}
          options={sortOptions}
          onChange={(value) => apply(() => state.setSort(value as RetailCatalogSort))}
        />
        <label className="col-span-2 flex min-h-11 items-center gap-2 text-sm">
          <Checkbox
            checked={state.showArchived}
            onCheckedChange={(value) => apply(() => state.setShowArchived(value === true))}
          />
          {t("retail.retailInventoryFilters.showArchivedItems")}
        </label>
      </div>
      <RetailReceiptFilterFields
        value={receiptFilters}
        onChange={(value) => apply(() => state.setReceiptFilters?.(value))}
      />
      {hasReceiptFilters && (
        <p className="text-xs text-muted-foreground">
          {t("retail.retailInventoryFilters.showingCurrentStockOfVariantsReceived")}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2 border-t pt-3">
        <Button
          size="sm"
          variant={includesZeroStock ? "secondary" : "outline"}
          onClick={() => apply(() => state.setStockStatus(includesZeroStock ? DEFAULT_RETAIL_STOCK_STATUS : "all"))}
        >
          {includesZeroStock ? "Hide zero-stock items" : "Show zero-stock items"}
        </Button>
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
          <Button
            size="sm"
            variant="outline"
            className="gap-1"
            onClick={() => apply(() => state.setShowArchived(false))}
          >
            {t("retail.retailInventoryFilters.archivedIncluded")}
            <X className="h-3 w-3" />
          </Button>
        )}
        <Button variant="ghost" size="sm" onClick={reset} className="gap-1 text-primary">
          <RotateCcw className="h-3.5 w-3.5" /> {t("retail.retailInventoryFilters.clearAll")}
        </Button>
        <span className="ms-auto text-xs text-muted-foreground" aria-live="polite">
          {state.catalogPending
            ? "Updating…"
            : state.catalogFailed
              ? "Unavailable"
              : (state.catalogPage?.total ?? 0) + " products found"}
        </span>
      </div>
    </section>
  );
}
