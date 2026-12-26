import {
  DEFAULT_RETAIL_STOCK_STATUS,
  compareRetailSizes,
  type RetailPhotoStatus,
  type RetailPriceStatus,
} from "./retailInventoryTypes";
import type { useRetailInventoryState } from "./useRetailInventoryState";
import { EMPTY_RECEIPT_FILTERS } from "./RetailReceiptFilterFields";
import { retailText } from "@/i18n/catalog/retail";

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
  {
    value: "all",
    get label() {
      return retailText("retail.allStock");
    },
  },
  {
    value: "in",
    get label() {
      return retailText("retail.inStock");
    },
  },
  {
    value: "low",
    get label() {
      return retailText("retail.lowStock");
    },
  },
  {
    value: "out",
    get label() {
      return retailText("retail.outOfStock");
    },
  },
];
const photoOptions = [
  {
    value: "all",
    get label() {
      return retailText("retail.allPhotos");
    },
  },
  {
    value: "with",
    get label() {
      return retailText("retail.withPhoto");
    },
  },
  {
    value: "without",
    get label() {
      return retailText("retail.noPhoto");
    },
  },
];
const priceOptions = [
  {
    value: "all",
    get label() {
      return retailText("retail.allPrices");
    },
  },
  {
    value: "priced",
    get label() {
      return retailText("retail.priced");
    },
  },
  {
    value: "unpriced",
    get label() {
      return retailText("retail.unpriced");
    },
  },
];
export const sortOptions = [
  {
    value: "newest",
    get label() {
      return retailText("retail.newestFirst");
    },
  },
  {
    value: "name",
    get label() {
      return retailText("retail.productNameAZ");
    },
  },
  {
    value: "brand",
    get label() {
      return retailText("retail.brandAZ");
    },
  },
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
    { value: "", label: retailText("retail.allBrands") },
    ...(brandKeys.has("none") ? [{ value: "none", label: retailText("retail.otherNoBrand") }] : []),
    ...state.brands
      .filter((brand) => !brand.isNoBrand && brandKeys.has(String(brand.id)))
      .map((brand) => ({ value: String(brand.id), label: brand.name })),
  ];
}

function categoryOptions(state: State): FilterOption[] {
  return [
    { value: "", label: retailText("retail.allCategories") },
    ...(state.filterFacets?.hasUncategorized
      ? [{ value: "__uncategorized__", label: retailText("retail.uncategorized") }]
      : []),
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
    { value: "", label: retailText("retail.allLocations") },
    ...state.locations.map((location) => ({ value: String(location.id), label: location.name })),
  ];
  return [
    {
      label: retailText("retail.location"),
      value: state.locationId,
      options: locationOptions,
      change: state.setLocationId,
      defaultValue: "",
    },
    {
      label: retailText("retail.brand"),
      value: state.expandedBrandKey ?? "",
      options: brandOptions(state),
      change: (v: string) => state.setExpandedBrandKey(v || null),
      defaultValue: "",
    },
    {
      label: retailText("retail.category"),
      value: state.categoryKey ?? "",
      options: categoryOptions(state),
      change: (v: string) => state.setCategoryKey(v || null),
      defaultValue: "",
    },
    {
      label: retailText("retail.color"),
      value: state.color,
      options: values("All colors", state.colors),
      change: state.setColor,
      defaultValue: "",
    },
    {
      label: retailText("retail.size"),
      value: state.size,
      options: values("All sizes", [...state.sizes].sort(compareRetailSizes)),
      change: state.setSize,
      defaultValue: "",
    },
    {
      label: retailText("retail.stockStatus"),
      value: state.stockStatus,
      options: stockOptions,
      change: state.setStockStatus,
      defaultValue: DEFAULT_RETAIL_STOCK_STATUS,
    },
    {
      label: retailText("retail.photos"),
      value: state.photoStatus,
      options: photoOptions,
      change: (v: string) => state.setPhotoStatus(v as RetailPhotoStatus),
      defaultValue: "all",
    },
    {
      label: retailText("retail.sellingPrice"),
      value: state.priceStatus,
      options: priceOptions,
      change: (v: string) => state.setPriceStatus(v as RetailPriceStatus),
      defaultValue: "all",
    },
  ];
}
