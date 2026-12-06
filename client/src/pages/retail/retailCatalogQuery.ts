import type { RetailCatalogSort, RetailPhotoStatus, RetailPriceStatus } from "./retailInventoryTypes";

interface CatalogFilterValues {
  locationId: string;
  debouncedSearch: string;
  color: string;
  size: string;
  stockStatus: string;
  showArchived: boolean;
}

/** Query string for the legacy grouped catalog navigation. */
export function navigationQueryString(filters: CatalogFilterValues): string {
  const params = new URLSearchParams({ stockStatus: filters.stockStatus });
  if (filters.locationId) params.set("locationId", filters.locationId);
  if (filters.debouncedSearch) params.set("search", filters.debouncedSearch);
  if (filters.color) params.set("color", filters.color);
  if (filters.size) params.set("size", filters.size);
  if (filters.showArchived) params.set("archived", "include");
  return params.toString();
}

interface CatalogPageValues extends CatalogFilterValues {
  page: number;
  sort: RetailCatalogSort;
  categoryKey: string | null;
  expandedBrandKey: string | null;
  photoStatus: RetailPhotoStatus;
  priceStatus: RetailPriceStatus;
  headerFilters?: string;
}

/** Query string for one page of the flat, filtered catalog. */
export function catalogQueryString(filters: CatalogPageValues): string {
  const { stockStatus, sort } = filters;
  const params = new URLSearchParams({ page: String(filters.page), pageSize: "60", stockStatus, sort });
  if (filters.debouncedSearch) params.set("search", filters.debouncedSearch);
  if (filters.color) params.set("color", filters.color);
  if (filters.size) params.set("size", filters.size);
  if (filters.categoryKey) params.set("category", filters.categoryKey);
  if (filters.expandedBrandKey) params.set("brandId", filters.expandedBrandKey);
  if (filters.photoStatus !== "all") params.set("photoStatus", filters.photoStatus);
  if (filters.priceStatus !== "all") params.set("priceStatus", filters.priceStatus);
  if (filters.locationId) params.set("locationId", filters.locationId);
  if (filters.showArchived) params.set("archived", "include");
  if (filters.headerFilters) params.set("headerFilters", filters.headerFilters);
  return params.toString();
}
