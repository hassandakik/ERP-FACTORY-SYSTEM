// Stock of the open location: current, opening and closing inventory reads and the
// group/item summaries built from them.
import { useQuery } from "@tanstack/react-query";
import type { AuthMe } from "@shared/apiTypes";
import { locationInventoryFullUrl } from "@/api/inventoryApi";
import { useStockGroupSummaries } from "./useStockGroupSummaries";
import type { InventoryItem } from "./locationInventoryTypes";
import type { LocationPeriod, LocationSelection, LocationStockFilters } from "./locationInventoryFeatureTypes";

interface UseLocationStockParams {
  posUser?: AuthMe;
  companyId: number | undefined;
  selection: Pick<LocationSelection, "location" | "group" | "viewAllItems" | "showNegativeStock">;
  filters: Pick<
    LocationStockFilters,
    "groupSearchTerm" | "groupCategoryFilter" | "itemSearchTerm" | "itemCategoryFilter"
  >;
  period: Pick<LocationPeriod, "fromDate" | "asOfDate" | "showZeroStock">;
}

function useInventoryAt(url: string | null, companyId: number | undefined) {
  return useQuery<InventoryItem[]>({
    queryKey: url ? [url] : [],
    enabled: !!url && !!companyId,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

type StockLocation = UseLocationStockParams["selection"]["location"];

function currentInventoryUrl(location: StockLocation, includeZero: boolean) {
  return location ? locationInventoryFullUrl(location.id, includeZero ? "includeZero=true" : "") : null;
}

function asOfInventoryUrl(location: StockLocation, date: string) {
  return location && date ? locationInventoryFullUrl(location.id, `asOfDate=${encodeURIComponent(date)}`) : null;
}

export function useLocationStock({ posUser, companyId, selection, filters, period }: UseLocationStockParams) {
  const { location, group, viewAllItems, showNegativeStock } = selection;
  const { fromDate, asOfDate, showZeroStock } = period;

  // Inventory URLs are the cache identity. Do not append companyId as another
  // query-key element: location IDs are globally unique and the server enforces
  // company/location access. Using the exact URL lets every identical caller
  // share the same TanStack Query cache entry and in-flight request.
  // The flat item list must be able to select zero even if the group toggle is off.
  const includeZero = showZeroStock || viewAllItems;
  const currentUrl = currentInventoryUrl(location, includeZero);
  const current = useInventoryAt(currentUrl, companyId);

  const openingUrl = asOfInventoryUrl(location, fromDate);
  const opening = useInventoryAt(openingUrl, companyId);

  const closingUrl = asOfInventoryUrl(location, asOfDate);
  const closing = useInventoryAt(closingUrl, companyId);

  // Treat the historical movement inputs as a pair. A rejected or malformed
  // opening response must not turn a valid closing count into a fabricated increase.
  const movementReady =
    opening.isSuccess && closing.isSuccess && Array.isArray(opening.data) && Array.isArray(closing.data);

  const summaries = useStockGroupSummaries({
    openingInventoryData: movementReady ? (opening.data ?? []) : [],
    inventoryData: current.data ?? [],
    closingInventoryData: movementReady ? (closing.data ?? []) : [],
    openingInventoryLoading: opening.isLoading,
    closingInventoryLoading: closing.isLoading,
    inventoryLoading: current.isLoading,
    fromDate,
    asOfDate,
    showZeroStock,
    showNegativeStock,
    groupSearchTerm: filters.groupSearchTerm,
    groupCategoryFilter: filters.groupCategoryFilter,
    itemSearchTerm: filters.itemSearchTerm,
    itemCategoryFilter: filters.itemCategoryFilter,
    selectedGroup: group,
    currentLocationId: location?.id,
    viewAllItems,
  });

  // The server is authoritative: unauthorized POS inventory responses null both
  // cost fields. One capability value is then shared by every inventory view so
  // group summaries, item rows, totals and cost exports cannot disagree.
  const canViewCost =
    !posUser ||
    summaries.activeInventoryData.some((item) => item.averageRate !== null && item.averageRate !== undefined);

  return { ...summaries, canViewCost };
}

export type LocationStock = ReturnType<typeof useLocationStock>;
