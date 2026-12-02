import type { QueryClient } from "@tanstack/react-query";
import { invalidateApiFamily } from "@/lib/frontendDataArchitecture";

/** Refresh both URL-keyed stock views and segmented bale-history keys after a correction. */
export function invalidateBaleCorrectionQueries(queryClient: QueryClient): void {
  for (const family of [
    "/api/factory/bales",
    "/api/factory/customer-orders",
    "/api/factory/location-inventory",
    "/api/factory/v5/location-summary",
    "/api/factory/bale-product-history",
  ]) {
    void invalidateApiFamily(queryClient, family);
  }
}
