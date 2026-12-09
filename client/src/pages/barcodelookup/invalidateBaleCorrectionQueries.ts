import type { QueryClient } from "@tanstack/react-query";
import { invalidateApiFamily } from "@/lib/frontendDataArchitecture";
import { API } from "@/lib/api/endpoints";

/** Refresh both URL-keyed stock views and segmented bale-history keys after a correction. */
export function invalidateBaleCorrectionQueries(queryClient: QueryClient): void {
  for (const family of [
    API.factory.bales.path,
    API.factory.customerOrders.path,
    "/api/factory/location-inventory",
    "/api/factory/v5/location-summary",
    "/api/factory/bale-product-history",
  ]) {
    void invalidateApiFamily(queryClient, family);
  }
}
