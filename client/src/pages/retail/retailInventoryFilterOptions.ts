import {
  DEFAULT_RETAIL_STOCK_STATUS,
  compareRetailSizes,
  type RetailPhotoStatus,
  type RetailPriceStatus,
} from "./retailInventoryTypes";
import type { useRetailInventoryState } from "./useRetailInventoryState";
import { EMPTY_RECEIPT_FILTERS } from "./RetailReceiptFilterFields";

type State = ReturnType<typeof useRetailInventoryState>;
export type FilterOption = { value: string; label: string };

export interface InventoryFilter {
  label: string;
  value: string;
  options: FilterOption[];
  change: (value: string) => void;
  defaultValue: string;
}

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
export const sortOptions = [
  { value: "newest", label: "Newest first" },
  { value: "name", label: "Product name A–Z" },
  { value: "brand", label: "Brand A–Z" },
];

/** Clears every inventory filter back to its default. */
export function resetInventoryFilters(state: State) {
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
}

function brandOptions(state: State): FilterOption[] {
  const brandKeys = new Set(state.filterFacets?.brandKeys ?? []);
  return [
    { value: "", label: "All brands" },
    ...(brandKeys.has("none") ? [{ value: "none", label: "Other / No Brand" }] : []),
    ...state.brands
      .filter((brand) => !brand.isNoBrand && brandKeys.has(String(brand.id)))
      .map((brand) => ({ value: String(brand.id), label: brand.name })),
  ];
}

function categoryOptions(state: State): FilterOption[] {
  return [
    { value: "", label: "All categories" },
    ...(state.filterFacets?.hasUncategorized ? [{ value: "__uncategorized__", label: "Uncategorized" }] : []),
    ...Array.from(new Map(state.categories.map((category) => [category.trim().toLowerCase(), category])).entries()).map(
      ([value, label]) => ({ value, label })
    ),
  ];
}

const values = (all: string, entries: string[]) => [
  { value: "", label: all },
  ...entries.map((entry) => ({ value: entry, label: entry })),
];

/** The select filters shown on the inventory page, in display order. */
export function buildInventoryFilters(state: State): InventoryFilter[] {
  const locationOptions = [
    { value: "", label: "All locations" },
    ...state.locations.map((location) => ({ value: String(location.id), label: location.name })),
  ];
  return [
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
      options: brandOptions(state),
      change: (v: string) => state.setExpandedBrandKey(v || null),
      defaultValue: "",
    },
    {
      label: "Category",
      value: state.categoryKey ?? "",
      options: categoryOptions(state),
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
}
